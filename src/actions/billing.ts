"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireViewer } from "@/lib/auth";
import { createBillingProvider, upgradesAvailable } from "@/lib/billing";
import { activateLocalPlan, keepCurrentPlan, scheduleDowngrade } from "@/lib/billing/service";
import { prisma } from "@/lib/db";
import { PLAN_LABEL, planRank, type Plan } from "@/lib/domain";
import { PaymentSetupError, paymentNotice, type SetupNotice } from "@/lib/setup";
import { withQuery } from "@/lib/urls";
import { planChangeSchema } from "@/lib/validation";

import type { ActionResult } from "./member";

/**
 * True when this change can't be made without Stripe: an upgrade, or any change
 * to a plan Stripe is charging for. Moving down from any other plan always works.
 */
async function needsStripe(viewer: { id: string; plan: Plan }, plan: Plan): Promise<boolean> {
  if (createBillingProvider().name === "stripe") return false;
  if (planRank(plan) > planRank(viewer.plan) && !upgradesAvailable()) return true;
  const current = await prisma.subscription.findUnique({ where: { userId: viewer.id } });
  return current?.provider === "stripe" && current.status !== "CANCELED";
}

/**
 * Entry point for the plan modal (spec §6.6). Sends the member to Checkout, the
 * billing portal, or the local confirmation page. The plan does not change here.
 * Returns only when payments are not set up.
 */
export async function startPlanChange(input: unknown): Promise<{ setup: SetupNotice }> {
  const viewer = await requireViewer();
  const { plan, returnTo } = planChangeSchema.parse(input);
  if (plan === viewer.plan) redirect("/account");

  const request = { userId: viewer.id, email: viewer.email, plan, returnTo };
  if (await needsStripe(viewer, plan)) return { setup: paymentNotice() };
  let url: string;
  try {
    url =
      planRank(plan) > planRank(viewer.plan)
        ? await createBillingProvider().upgradeUrl(request)
        : await createBillingProvider().downgradeUrl(request);
  } catch (error) {
    if (!(error instanceof PaymentSetupError)) throw error;
    console.error("[billing] Stripe refused our settings:", error);
    return { setup: paymentNotice() };
  }
  redirect(url);
}

/** The local stand-in for a completed payment. Refused when Stripe is in charge. */
export async function confirmLocalPlanChange(input: unknown): Promise<never> {
  const viewer = await requireViewer();
  const { plan, returnTo } = planChangeSchema.parse(input);
  if (createBillingProvider().name !== "local") {
    throw new Error("Plan changes go through Stripe when it is configured.");
  }
  if (await needsStripe(viewer, plan)) throw new Error("Payments are not set up.");

  if (planRank(plan) > planRank(viewer.plan)) {
    await activateLocalPlan(viewer.id, plan);
    revalidatePath("/", "layout");
    redirect(withQuery(returnTo ?? "/account", { upgraded: "1" }));
  }
  if (planRank(plan) < planRank(viewer.plan)) await scheduleDowngrade(viewer.id, plan);
  revalidatePath("/", "layout");
  redirect("/account?changed=1");
}

/** Undoes a downgrade or cancellation that has not taken effect. */
export async function keepPlan(): Promise<ActionResult> {
  const viewer = await requireViewer();
  await keepCurrentPlan(viewer.id);
  revalidatePath("/account");
  return { ok: true, message: `You’re staying on the ${PLAN_LABEL[viewer.plan]} plan.` };
}
