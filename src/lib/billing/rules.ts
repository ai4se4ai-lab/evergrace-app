import type { Plan } from "../domain";

/** Billing rules with no I/O (docs/specs BIL-1…4). */

export const PERIOD_DAYS = 30;
export const PLAN_CENTS: Record<Plan, number> = { BASIC: 0, MEMBER: 900, PREMIUM: 1900 };
export type SubscriptionStatus = "ACTIVE" | "PAST_DUE" | "CANCELED";

export function addPeriod(from: Date): Date {
  return new Date(from.getTime() + PERIOD_DAYS * 86_400_000);
}

export type DueAction = { action: "none" } | { action: "cancel" } | { action: "renew"; plan: Plan };

/** Only locally billed plans: Stripe runs its own clock and comps do not expire. */
export function resolveDue(
  sub: { provider: string; plan: Plan; pendingPlan: Plan | null; currentPeriodEnd: Date | null },
  now: Date,
): DueAction {
  if (sub.provider !== "local" || !sub.currentPeriodEnd || sub.currentPeriodEnd > now) {
    return { action: "none" };
  }
  if (sub.pendingPlan === "BASIC") return { action: "cancel" };
  return { action: "renew", plan: sub.pendingPlan ?? sub.plan };
}

/** `past_due` means Stripe is still retrying the card, so access continues. */
export function stripeStatus(status: string | undefined): SubscriptionStatus {
  if (status === "active" || status === "trialing") return "ACTIVE";
  if (status === "past_due") return "PAST_DUE";
  return "CANCELED";
}

export function planFromStripe(
  priceId: string | undefined,
  prices: { member?: string; premium?: string },
): Plan | null {
  if (!priceId) return null;
  if (priceId === prices.premium) return "PREMIUM";
  if (priceId === prices.member) return "MEMBER";
  return null;
}

export function formatCents(cents: number): string {
  return (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
}
