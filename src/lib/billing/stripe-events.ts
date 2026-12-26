import { Prisma } from "@prisma/client";

import { prisma } from "../db";
import type { Plan } from "../domain";
import { env } from "../env";
import { planFromStripe, stripeStatus } from "./rules";
import { setSubscription } from "./service";

type Db = Prisma.TransactionClient;
type Metadata = { userId?: string } | null;

export type StripeEvent = { id: string; type: string; data: { object: unknown } };

type CheckoutSession = {
  client_reference_id?: string | null;
  customer?: string | null;
  subscription?: string | null;
};
type StripeSubscription = {
  id: string;
  customer: string;
  status?: string;
  metadata?: Metadata;
  cancel_at_period_end?: boolean;
  current_period_end?: number;
  items?: { data?: { price?: { id?: string }; current_period_end?: number }[] };
};
type StripeInvoice = {
  id: string;
  customer: string;
  amount_paid?: number;
  lines?: { data?: { description?: string | null }[] };
  subscription_details?: { metadata?: Metadata };
  parent?: { subscription_details?: { metadata?: Metadata } };
};

/** The member is not linked yet. Failing makes Stripe send the event again. */
export class UnknownCustomer extends Error {}

async function findMember(tx: Db, customer: string, metadata?: Metadata) {
  const user =
    (await tx.user.findFirst({ where: { stripeCustomerId: customer } })) ??
    (metadata?.userId ? await tx.user.findUnique({ where: { id: metadata.userId } }) : null);
  if (!user) throw new UnknownCustomer(`No member for Stripe customer ${customer}.`);
  return user;
}

const handlers: Record<string, (tx: Db, object: unknown) => Promise<void>> = {
  // Only links the accounts. The plan comes from the subscription events, which
  // state what was actually bought.
  async "checkout.session.completed"(tx, object) {
    const session = object as CheckoutSession;
    if (!session.client_reference_id || !session.customer) return;
    await tx.user.updateMany({
      where: { id: session.client_reference_id },
      data: {
        stripeCustomerId: session.customer,
        stripeSubscriptionId: session.subscription ?? undefined,
      },
    });
  },

  "customer.subscription.created": syncSubscription,
  "customer.subscription.updated": syncSubscription,
  async "customer.subscription.deleted"(tx, object) {
    await syncSubscription(tx, { ...(object as StripeSubscription), status: "canceled" });
  },

  async "invoice.paid"(tx, object) {
    const invoice = object as StripeInvoice;
    const metadata =
      invoice.parent?.subscription_details?.metadata ?? invoice.subscription_details?.metadata;
    const user = await findMember(tx, invoice.customer, metadata);
    await tx.invoice.upsert({
      where: { externalId: invoice.id },
      update: {},
      create: {
        userId: user.id,
        externalId: invoice.id,
        provider: "stripe",
        description: invoice.lines?.data?.[0]?.description ?? "EverGrace subscription",
        amountCents: invoice.amount_paid ?? 0,
      },
    });
  },
};

async function syncSubscription(tx: Db, object: unknown): Promise<void> {
  const sub = object as StripeSubscription;
  const user = await findMember(tx, sub.customer, sub.metadata);
  const status = stripeStatus(sub.status);

  // Events can arrive late. One about a different subscription must not end the
  // current one, and an old "active" must not revive one that has ended.
  const current = await tx.subscription.findUnique({ where: { userId: user.id } });
  if (current?.provider === "stripe" && user.stripeSubscriptionId) {
    const same = user.stripeSubscriptionId === sub.id;
    if (!same && status === "CANCELED") return;
    if (same && current.status === "CANCELED") return;
  }

  const item = sub.items?.data?.[0];
  const plan: Plan | null =
    status === "CANCELED"
      ? "BASIC"
      : planFromStripe(item?.price?.id, {
          member: env.stripe.priceMember,
          premium: env.stripe.pricePremium,
        });
  if (!plan) throw new Error(`Stripe price ${item?.price?.id} is not one of ours.`);

  const periodEnd = sub.current_period_end ?? item?.current_period_end;
  await tx.user.update({
    where: { id: user.id },
    data: { stripeCustomerId: sub.customer, stripeSubscriptionId: sub.id },
  });
  await setSubscription(tx, user.id, {
    provider: "stripe",
    plan,
    status,
    currentPeriodEnd: status !== "CANCELED" && periodEnd ? new Date(periodEnd * 1000) : null,
    pendingPlan: status !== "CANCELED" && sub.cancel_at_period_end ? "BASIC" : null,
  });
}

/** Handles an event once. The marker commits with the change, never without it. */
export async function handleStripeEvent(event: StripeEvent): Promise<"handled" | "duplicate" | "ignored"> {
  const handler = handlers[event.type];
  if (!handler) return "ignored";
  try {
    await prisma.$transaction(async (tx) => {
      await tx.processedWebhook.create({ data: { id: `stripe:${event.id}` } });
      await handler(tx, event.data.object);
    });
    return "handled";
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002" &&
      error.meta?.modelName === "ProcessedWebhook"
    ) {
      return "duplicate";
    }
    throw error;
  }
}
