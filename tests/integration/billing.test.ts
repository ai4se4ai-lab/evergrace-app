import { beforeEach, describe, expect, it } from "vitest";

import { setMemberPlan } from "@/actions/admin-people";
import { confirmLocalPlanChange, keepPlan, startPlanChange } from "@/actions/billing";
import {
  activateLocalPlan,
  applyDueChanges,
  grantComplimentaryPlan,
  scheduleDowngrade,
} from "@/lib/billing/service";
import { prisma } from "@/lib/db";
import * as fx from "../setup/fixtures";

const DAY = 86_400_000;
const planOf = async (id: string) => (await prisma.user.findUniqueOrThrow({ where: { id } })).plan;
const subOf = (userId: string) => prisma.subscription.findUnique({ where: { userId } });
const in31Days = () => new Date(Date.now() + 31 * DAY);

beforeEach(fx.reset);

describe("BIL-1 upgrading", () => {
  it("changes nothing until the member confirms, then opens a 30-day period with an invoice", async () => {
    const person = await fx.member();
    await fx.signInAs(person);
    const url = await fx.redirectOf(startPlanChange({ plan: "PREMIUM", returnTo: "/library/x" }));
    expect(url).toBe("/account/confirm?plan=PREMIUM&returnTo=%2Flibrary%2Fx");
    expect(await planOf(person.id)).toBe("BASIC");

    expect(await fx.redirectOf(confirmLocalPlanChange({ plan: "PREMIUM", returnTo: "/library/x" }))).toBe(
      "/library/x?upgraded=1",
    );
    expect(await planOf(person.id)).toBe("PREMIUM");
    const days = ((await subOf(person.id))!.currentPeriodEnd!.getTime() - Date.now()) / DAY;
    expect(days).toBeGreaterThan(27);
    expect(days).toBeLessThan(32);
    expect(await prisma.invoice.findMany()).toMatchObject([{ userId: person.id, amountCents: 1900 }]);
  });

  it("ignores a return address on another site", async () => {
    await fx.signInAs(await fx.member());
    expect(await fx.redirectOf(confirmLocalPlanChange({ plan: "MEMBER", returnTo: "//evil.example" }))).toBe(
      "/account?upgraded=1",
    );
  });

  it("does not bill again when the confirmation is sent twice", async () => {
    await fx.signInAs(await fx.member());
    await fx.redirectOf(confirmLocalPlanChange({ plan: "MEMBER" }));
    await fx.redirectOf(confirmLocalPlanChange({ plan: "MEMBER" }));
    expect(await prisma.invoice.count()).toBe(1);
  });
});

describe("BIL-2 moving down or cancelling", () => {
  it("keeps the paid plan until the period ends, then applies the change", async () => {
    const person = await fx.member();
    await activateLocalPlan(person.id, "PREMIUM");
    await fx.signInAs(person);
    await fx.redirectOf(confirmLocalPlanChange({ plan: "MEMBER" }));
    expect(await planOf(person.id)).toBe("PREMIUM");
    expect(await applyDueChanges()).toBe(0);

    expect(await applyDueChanges(in31Days())).toBe(1);
    expect(await planOf(person.id)).toBe("MEMBER");
    expect(await prisma.invoice.findFirst({ orderBy: { createdAt: "desc" } })).toMatchObject({ amountCents: 900 });
  });

  it("cancels to Basic without a further invoice", async () => {
    const person = await fx.member();
    await activateLocalPlan(person.id, "MEMBER");
    await scheduleDowngrade(person.id, "BASIC");
    await applyDueChanges(in31Days());
    expect(await planOf(person.id)).toBe("BASIC");
    expect(await subOf(person.id)).toMatchObject({ status: "CANCELED", currentPeriodEnd: null });
    expect(await prisma.invoice.count()).toBe(1);
  });

  it("can be undone before it takes effect", async () => {
    const person = await fx.member();
    await activateLocalPlan(person.id, "MEMBER");
    await scheduleDowngrade(person.id, "BASIC");
    await fx.signInAs(person);
    await keepPlan();
    await applyDueChanges(in31Days());
    expect(await planOf(person.id)).toBe("MEMBER");
  });
});

describe("BIL-3 renewals", () => {
  it("renews once when several workers run together", async () => {
    const person = await fx.member();
    await activateLocalPlan(person.id, "MEMBER");
    await Promise.all(Array.from({ length: 5 }, () => applyDueChanges(in31Days())));
    expect(await prisma.invoice.count()).toBe(2);
  });

  it("bills once, not once per month, after a long outage", async () => {
    const person = await fx.member();
    await activateLocalPlan(person.id, "MEMBER");
    const later = new Date(Date.now() + 200 * DAY);
    await applyDueChanges(later);
    await applyDueChanges(later);
    expect(await prisma.invoice.count()).toBe(2);
    expect((await subOf(person.id))!.currentPeriodEnd!.getTime()).toBeGreaterThan(later.getTime());
  });
});

describe("BIL-5 complimentary plans", () => {
  it("are given by staff, cost nothing and do not expire", async () => {
    const [boss, person] = [await fx.staff(), await fx.member()];
    await fx.signInAs(boss);
    expect((await setMemberPlan(person.id, "PREMIUM")).ok).toBe(true);
    await applyDueChanges(in31Days());
    expect(await planOf(person.id)).toBe("PREMIUM");
    expect(await prisma.invoice.count()).toBe(0);
    expect(await prisma.auditLog.findFirst()).toMatchObject({ target: person.email, detail: "Premium" });
  });

  it("are refused over a live Stripe subscription", async () => {
    const person = await fx.member({ plan: "MEMBER" });
    await prisma.subscription.create({
      data: { userId: person.id, provider: "stripe", plan: "MEMBER", status: "PAST_DUE" },
    });
    await expect(grantComplimentaryPlan(person.id, "PREMIUM")).rejects.toThrow(/Stripe/);
    await fx.signInAs(await fx.staff());
    expect(await setMemberPlan(person.id, "PREMIUM")).toMatchObject({ ok: false });
    expect(await planOf(person.id)).toBe("MEMBER");
  });
});
