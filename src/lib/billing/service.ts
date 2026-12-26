import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";

import { prisma } from "../db";
import { PLAN_LABEL, type Plan } from "../domain";
import { addPeriod, PLAN_CENTS, resolveDue } from "./rules";

type Db = Prisma.TransactionClient;

export class BillingError extends Error {}

/**
 * The only code that writes `User.plan`. The subscription row and the plan it
 * grants always change together.
 */
export async function setSubscription(
  tx: Db,
  userId: string,
  data: {
    provider: "local" | "stripe" | "comp";
    plan: Plan;
    status: "ACTIVE" | "PAST_DUE" | "CANCELED";
    currentPeriodEnd: Date | null;
    pendingPlan?: Plan | null;
  },
): Promise<void> {
  const row = { ...data, pendingPlan: data.pendingPlan ?? null };
  await tx.subscription.upsert({
    where: { userId },
    update: row,
    create: { userId, ...row },
  });
  await tx.user.update({
    where: { id: userId },
    data: { plan: data.status === "CANCELED" ? "BASIC" : data.plan },
  });
}

/** A confirmed purchase in local billing mode. No money moves. */
export async function activateLocalPlan(userId: string, plan: Plan, now = new Date()): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await setSubscription(tx, userId, {
      provider: "local",
      plan,
      status: "ACTIVE",
      currentPeriodEnd: addPeriod(now),
    });
    await tx.invoice.create({ data: localInvoice(userId, plan, "started") });
  });
}

function localInvoice(userId: string, plan: Plan, what: "started" | "renewed") {
  return {
    userId,
    externalId: `local_${randomUUID()}`,
    provider: "local",
    description: `${PLAN_LABEL[plan]} plan ${what}`,
    amountCents: PLAN_CENTS[plan],
  };
}

/** Moves down at the end of the paid period. Returns the date, or null if immediate. */
export async function scheduleDowngrade(userId: string, plan: Plan): Promise<Date | null> {
  return prisma.$transaction(async (tx) => {
    const sub = await tx.subscription.findUnique({ where: { userId } });
    if (sub?.provider === "local" && sub.status === "ACTIVE" && sub.currentPeriodEnd) {
      await tx.subscription.update({ where: { userId }, data: { pendingPlan: plan } });
      return sub.currentPeriodEnd;
    }
    // A complimentary plan has no paid period to run out.
    await setSubscription(tx, userId, {
      provider: "comp",
      plan,
      status: plan === "BASIC" ? "CANCELED" : "ACTIVE",
      currentPeriodEnd: null,
    });
    return null;
  });
}

export async function keepCurrentPlan(userId: string): Promise<void> {
  await prisma.subscription.updateMany({
    where: { userId, provider: "local", status: "ACTIVE" },
    data: { pendingPlan: null },
  });
}

/** Renewals and scheduled changes. Run by the worker; safe to run anywhere, any time. */
export async function applyDueChanges(now = new Date()): Promise<number> {
  const due = await prisma.subscription.findMany({
    where: { provider: "local", status: "ACTIVE", currentPeriodEnd: { lte: now } },
    take: 200,
  });

  let applied = 0;
  for (const sub of due) {
    const action = resolveDue(
      { ...sub, plan: sub.plan as Plan, pendingPlan: sub.pendingPlan as Plan | null },
      now,
    );
    if (action.action === "none") continue;

    await prisma.$transaction(async (tx) => {
      // Lock, then look again: another replica may have handled it, or the
      // member may have changed their mind a moment ago.
      const [current] = await tx.$queryRaw<{ end: Date; pending: string | null }[]>`
        SELECT "currentPeriodEnd" AS "end", "pendingPlan" AS "pending"
        FROM "Subscription" WHERE "id" = ${sub.id} FOR UPDATE`;
      if (
        current?.end?.getTime() !== sub.currentPeriodEnd!.getTime() ||
        current.pending !== sub.pendingPlan
      ) {
        return;
      }
      if (action.action === "cancel") {
        await setSubscription(tx, sub.userId, {
          provider: "local",
          plan: "BASIC",
          status: "CANCELED",
          currentPeriodEnd: null,
        });
      } else {
        const next = addPeriod(sub.currentPeriodEnd!);
        await setSubscription(tx, sub.userId, {
          provider: "local",
          plan: action.plan,
          status: "ACTIVE",
          // After a long outage, bill once from now rather than for every gap.
          currentPeriodEnd: next > now ? next : addPeriod(now),
        });
        await tx.invoice.create({ data: localInvoice(sub.userId, action.plan, "renewed") });
      }
      applied += 1;
    });
  }
  return applied;
}

/** A plan given by staff. Refused over a live Stripe subscription, which would keep charging. */
export async function grantComplimentaryPlan(userId: string, plan: Plan): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const sub = await tx.subscription.findUnique({ where: { userId } });
    if (sub?.provider === "stripe" && sub.status !== "CANCELED") {
      throw new BillingError(
        "This member pays through Stripe. Change or cancel their subscription there first.",
      );
    }
    await setSubscription(tx, userId, {
      provider: "comp",
      plan,
      status: plan === "BASIC" ? "CANCELED" : "ACTIVE",
      currentPeriodEnd: null,
    });
  });
}
