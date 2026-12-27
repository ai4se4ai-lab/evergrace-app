import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { confirmLocalPlanChange } from "@/actions/billing";
import { Button, ButtonLink } from "@/components/ui/button";
import { getViewer } from "@/lib/auth";
import { createBillingProvider, upgradesAvailable } from "@/lib/billing";
import { prisma } from "@/lib/db";
import { PLAN_LABEL, PLAN_PRICE, PLAN_UNLOCKS, planRank, PLANS, type Plan } from "@/lib/domain";
import { safePath } from "@/lib/urls";

export const metadata: Metadata = { title: "Confirm your plan" };

/**
 * Stand-in for Stripe when it is not configured: upgrades in test mode, and
 * moving down at any time. The plan is still
 * only written by the billing layer, never by the client.
 */
export default async function ConfirmPlanPage({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string; returnTo?: string }>;
}) {
  const viewer = await getViewer();
  if (!viewer) redirect("/login?next=/account");
  if (createBillingProvider().name !== "local") redirect("/account");

  const params = await searchParams;
  if (!PLANS.includes(params.plan as Plan)) notFound();
  const plan = params.plan as Plan;
  if (plan === viewer.plan) redirect("/account");
  const returnTo = safePath(params.returnTo) ?? undefined;

  const upgrade = planRank(plan) > planRank(viewer.plan);
  if (upgrade && !upgradesAvailable()) redirect("/account");
  const subscription = await prisma.subscription.findUnique({ where: { userId: viewer.id } });
  const paidUntil = subscription?.provider === "local" ? subscription.currentPeriodEnd : null;

  async function confirm() {
    "use server";
    await confirmLocalPlanChange({ plan, returnTo });
  }

  return (
    <main className="mx-auto max-w-[560px] px-7 pb-20 pt-16">
      <div className="rounded-[20px] border-2 border-line bg-surface p-10">
        <h1 className="m-0 mb-4 text-[2em]">
          {upgrade ? "Upgrade" : "Move down"} to {PLAN_LABEL[plan]}?
        </h1>
        <p className="mb-4 text-[1.1em]">
          <strong>{PLAN_PRICE[plan]}</strong> · {PLAN_UNLOCKS[plan]}
        </p>
        <p className="mb-6 text-[1.1em] text-muted">
          {upgrade
            ? "Your new videos open straight away. It renews each month until you change or cancel."
            : paidUntil
              ? `You keep ${PLAN_LABEL[viewer.plan]} until ${paidUntil.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}, then move to ${PLAN_LABEL[plan]}.`
              : "This takes effect straight away."}
        </p>
        {upgradesAvailable() ? (
          <p className="mb-8 rounded-control border-2 border-[var(--notice-line)] bg-[var(--notice-bg)] px-4 py-3 text-[var(--notice-fg)]">
            Test billing: this site isn’t connected to a payment provider, so no money is taken.
          </p>
        ) : null}

        <form action={confirm} className="flex flex-wrap gap-3">
          <Button type="submit" size="lg">
            {upgrade ? "Confirm upgrade" : "Confirm change"}
          </Button>
          <ButtonLink href={returnTo ?? "/account"} variant="outline" size="lg">
            Not now
          </ButtonLink>
        </form>
      </div>
    </main>
  );
}
