import { NextResponse, type NextRequest } from "next/server";

import { handleStripeEvent, UnknownCustomer, type StripeEvent } from "@/lib/billing/stripe-events";
import { env, stripeConfigured } from "@/lib/env";
import { verifyWebhook } from "@/lib/secrets";

/** The only way a paid Stripe plan is granted or removed (spec §6.6). */
export async function POST(request: NextRequest) {
  if (!stripeConfigured() || !env.stripe.webhookSecret) {
    return NextResponse.json({ error: "Stripe is not configured." }, { status: 503 });
  }
  const raw = await request.text();
  if (!verifyWebhook(raw, request.headers.get("stripe-signature"), env.stripe.webhookSecret)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  try {
    const outcome = await handleStripeEvent(JSON.parse(raw) as StripeEvent);
    return NextResponse.json({ received: true, outcome });
  } catch (error) {
    // Any failure status makes Stripe retry, which is what we want for both.
    console.error("[stripe]", error);
    return NextResponse.json(
      { error: "Not processed" },
      { status: error instanceof UnknownCustomer ? 409 : 500 },
    );
  }
}
