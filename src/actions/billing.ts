"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireViewer } from "@/lib/auth";
import { billing } from "@/lib/billing";
import { activateLocalPlan, keepCurrentPlan, scheduleDowngrade } from "@/lib/billing/service";
import { PLAN_LABEL, planRank } from "@/lib/domain";
import { withQuery } from "@/lib/urls";
import { planChangeSchema } from "@/lib/validation";

import type { ActionResult } from "./member";

/**
 * Entry point for the plan modal (spec §6.6). Sends the member to Checkout, the
 * billing portal, or the local confirmation page. The plan does not change here.
 */
export async function startPlanChange(input: unknown): Promise<never> {
  const viewer = await requireViewer();
  const { plan, returnTo } = planChangeSchema.parse(input);
  if (plan === viewer.plan) redirect("/account");

  const request = { userId: viewer.id, email: viewer.email, plan, returnTo };
  redirect(
    planRank(plan) > planRank(viewer.plan)
      ? await billing.upgradeUrl(request)
      : await billing.downgradeUrl(request),
  );
}

/** The local stand-in for a completed payment. Refused when Stripe is in charge. */
export async function confirmLocalPlanChange(input: unknown): Promise<never> {
  const viewer = await requireViewer();
  const { plan, returnTo } = planChangeSchema.parse(input);
  if (billing.name !== "local") {
    throw new Error("Plan changes go through Stripe when it is configured.");
  }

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
  return { ok: true, message: `You’re staying on ${PLAN_LABEL[viewer.plan]}.` };
}
