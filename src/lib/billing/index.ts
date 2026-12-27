import { prisma } from "../db";
import type { Plan } from "../domain";
import { env, stripeGaps } from "../env";
import { PaymentSetupError } from "../setup";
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
  /** Where receipts go, after the member’s address changes. */
  updateEmail(customerId: string, email: string): Promise<void>;
}

class LocalBilling implements BillingProvider {
  readonly name = "local";
  async upgradeUrl({ plan, returnTo }: PlanRequest): Promise<string> {
    return withQuery("/account/confirm", returnTo ? { plan, returnTo } : { plan });
  }
  downgradeUrl(request: PlanRequest): Promise<string> {
    return this.upgradeUrl({ ...request, returnTo: undefined });
  }
  async updateEmail(): Promise<void> {}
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

  async updateEmail(customerId: string, email: string): Promise<void> {
    await this.request(`customers/${encodeURIComponent(customerId)}`, { email });
  }

  private async request(path: string, body: Record<string, string>): Promise<{ url: string }> {
    const response = await fetch(`${this.config.apiBase}/${path}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.config.secretKey}` },
      body: new URLSearchParams(body),
    });
    if (!response.ok) {
      const message = `Stripe ${path} failed (${response.status}).`;
      // A wrong key or price. Anything else may work on another try.
      if ([400, 401, 403, 404].includes(response.status)) throw new PaymentSetupError(message);
      throw new Error(message);
    }
    return (await response.json()) as { url: string };
  }
}

export function createBillingProvider(config: StripeConfig = env.stripe): BillingProvider {
  return stripeGaps(config).length === 0 ? new StripeBilling(config) : new LocalBilling();
}

/** Upgrades need Stripe, or the test mode that gives them away. */
export const upgradesAvailable = () => createBillingProvider().name === "stripe" || env.billingTestMode;
