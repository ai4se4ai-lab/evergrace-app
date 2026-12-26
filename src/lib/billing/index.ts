import { prisma } from "../db";
import type { Plan } from "../domain";
import { env } from "../env";
import { withQuery } from "../urls";

/**
 * Payment providers (spec §6.6, docs/specs BIL-*). Neither changes a plan when
 * the member clicks: Stripe's webhook does, or the local confirmation page.
 */
export type PlanRequest = { userId: string; email: string; plan: Plan; returnTo?: string };

export interface BillingProvider {
  readonly name: "stripe" | "local";
  /** Where to send the member to complete an upgrade. */
  upgradeUrl(request: PlanRequest): Promise<string>;
  /** Where to send the member to move down or cancel. */
  downgradeUrl(request: PlanRequest): Promise<string>;
}

class LocalBilling implements BillingProvider {
  readonly name = "local";
  async upgradeUrl({ plan, returnTo }: PlanRequest): Promise<string> {
    return withQuery("/account/confirm", returnTo ? { plan, returnTo } : { plan });
  }
  downgradeUrl(request: PlanRequest): Promise<string> {
    return this.upgradeUrl({ ...request, returnTo: undefined });
  }
}

type StripeConfig = typeof env.stripe;

class StripeBilling implements BillingProvider {
  readonly name = "stripe";
  constructor(private readonly config: StripeConfig) {}

  async upgradeUrl(request: PlanRequest): Promise<string> {
    const { userId, email, plan, returnTo } = request;
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: { subscription: true },
    });
    // A second Checkout would create a second subscription and charge twice.
    if (user.subscription?.provider === "stripe" && user.subscription.status !== "CANCELED") {
      return this.downgradeUrl(request);
    }

    const price = plan === "PREMIUM" ? this.config.pricePremium : this.config.priceMember;
    if (!price) throw new Error(`No Stripe price configured for plan ${plan}.`);

    const session = await this.request("checkout/sessions", {
      mode: "subscription",
      "line_items[0][price]": price,
      "line_items[0][quantity]": "1",
      ...(user.stripeCustomerId ? { customer: user.stripeCustomerId } : { customer_email: email }),
      client_reference_id: userId,
      // On the subscription too, because its events can arrive before the
      // checkout event that links the customer to the member.
      "subscription_data[metadata][userId]": userId,
      success_url: `${env.appUrl}${withQuery(returnTo ?? "/account", { upgraded: "1" })}`,
      cancel_url: `${env.appUrl}/account?cancelled=1`,
    });
    return session.url;
  }

  async downgradeUrl({ userId }: PlanRequest): Promise<string> {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.stripeCustomerId) return "/account";
    const portal = await this.request("billing_portal/sessions", {
      customer: user.stripeCustomerId,
      return_url: `${env.appUrl}/account`,
    });
    return portal.url;
  }

  private async request(path: string, body: Record<string, string>): Promise<{ url: string }> {
    const response = await fetch(`${this.config.apiBase}/${path}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.config.secretKey}` },
      body: new URLSearchParams(body),
    });
    if (!response.ok) throw new Error(`Stripe ${path} failed (${response.status}).`);
    return (await response.json()) as { url: string };
  }
}

export function createBillingProvider(config: StripeConfig = env.stripe): BillingProvider {
  return config.secretKey && config.priceMember ? new StripeBilling(config) : new LocalBilling();
}

export const billing = createBillingProvider();
