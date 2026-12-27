import { createHmac, randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Before the app reads its environment.
vi.hoisted(() => {
  Object.assign(process.env, {
    STRIPE_SECRET_KEY: "sk_test_x",
    STRIPE_WEBHOOK_SECRET: "whsec_x",
    STRIPE_PRICE_MEMBER: "price_member",
    STRIPE_PRICE_PREMIUM: "price_premium",
  });
});

import { confirmLocalPlanChange, startPlanChange } from "@/actions/billing";
import { POST as webhook } from "@/app/api/stripe/webhook/route";
import { prisma } from "@/lib/db";
import * as fx from "../setup/fixtures";

type Send = { type: string; object: object; id?: string; secret?: string; at?: number };

async function send({ type, object, id = randomUUID(), secret = "whsec_x", at = Date.now() }: Send) {
  const body = JSON.stringify({ id, type, data: { object } });
  const t = Math.floor(at / 1000);
  const v1 = createHmac("sha256", secret).update(`${t}.${body}`).digest("hex");
  const response = await webhook(
    fx.http("/api/stripe/webhook", { method: "POST", body, headers: { "stripe-signature": `t=${t},v1=${v1}` } }),
  );
  return { status: response.status, body: await response.json() };
}

const subscription = (userId: string, overrides: object = {}) => ({
  id: "sub_1",
  customer: "cus_1",
  status: "active",
  metadata: { userId },
  items: { data: [{ price: { id: "price_member" }, current_period_end: 1_900_000_000 }] },
  ...overrides,
});
const planOf = async (id: string) => (await prisma.user.findUniqueOrThrow({ where: { id } })).plan;

beforeEach(async () => {
  await fx.reset();
  vi.restoreAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("webhook security", () => {
  it("refuses a wrong, missing or old signature", async () => {
    const person = await fx.member();
    const event = { type: "customer.subscription.created", object: subscription(person.id) };
    expect((await send({ ...event, secret: "other" })).status).toBe(400);
    expect((await send({ ...event, at: Date.now() - 3_600_000 })).status).toBe(400);
    const bare = await webhook(fx.http("/api/stripe/webhook", { method: "POST", body: "{}" }));
    expect(bare.status).toBe(400);
    expect(await planOf(person.id)).toBe("BASIC");
  });
});

describe("BIL-4 subscription events", () => {
  it("grants, changes and removes the plan", async () => {
    const person = await fx.member();
    const update = (o: object) =>
      send({ type: "customer.subscription.updated", object: subscription(person.id, o) });

    await send({ type: "customer.subscription.created", object: subscription(person.id) });
    expect(await planOf(person.id)).toBe("MEMBER");
    await update({ items: { data: [{ price: { id: "price_premium" } }] } });
    expect(await planOf(person.id)).toBe("PREMIUM");
    await update({ cancel_at_period_end: true });
    expect(await prisma.subscription.findFirst()).toMatchObject({ pendingPlan: "BASIC", status: "ACTIVE" });
    await send({ type: "customer.subscription.deleted", object: subscription(person.id) });
    expect(await planOf(person.id)).toBe("BASIC");
  });

  it("keeps access while a payment is late, and removes it when it is given up", async () => {
    const person = await fx.member();
    const update = (status: string) =>
      send({ type: "customer.subscription.updated", object: subscription(person.id, { status }) });
    await update("active");
    await update("past_due");
    expect(await planOf(person.id)).toBe("MEMBER");
    await update("unpaid");
    expect(await planOf(person.id)).toBe("BASIC");
  });

  it("handles a repeated event once", async () => {
    const person = await fx.member();
    await send({ type: "customer.subscription.created", object: subscription(person.id) });
    const invoice = { id: "in_1", customer: "cus_1", amount_paid: 900 };
    const results = await Promise.all(
      Array.from({ length: 3 }, () => send({ id: "evt_1", type: "invoice.paid", object: invoice })),
    );
    expect(results.map((r) => r.body.outcome).sort()).toEqual(["duplicate", "duplicate", "handled"]);
    expect(await prisma.invoice.count()).toBe(1);
  });

  it("asks Stripe to retry an event about someone it cannot place, then accepts it", async () => {
    const person = await fx.member();
    const event = { id: "evt_2", type: "invoice.paid", object: { id: "in_2", customer: "cus_9" } };
    expect((await send(event)).status).toBe(409);
    await send({
      type: "checkout.session.completed",
      object: { client_reference_id: person.id, customer: "cus_9", subscription: "sub_9" },
    });
    expect((await send(event)).status).toBe(200);
  });

  it("is not fooled by events that arrive late", async () => {
    const person = await fx.member();
    await send({ type: "customer.subscription.created", object: subscription(person.id) });
    await send({
      type: "customer.subscription.deleted",
      object: subscription(person.id, { id: "sub_old" }),
    });
    expect(await planOf(person.id)).toBe("MEMBER");

    await send({ type: "customer.subscription.deleted", object: subscription(person.id) });
    await send({ type: "customer.subscription.updated", object: subscription(person.id) });
    expect(await planOf(person.id)).toBe("BASIC");

    // Coming back later is a new subscription, and works.
    await send({ type: "customer.subscription.created", object: subscription(person.id, { id: "sub_2" }) });
    expect(await planOf(person.id)).toBe("MEMBER");
  });

  it("refuses a price it does not know instead of guessing a plan", async () => {
    const person = await fx.member();
    const object = subscription(person.id, { items: { data: [{ price: { id: "price_other" } }] } });
    expect((await send({ type: "customer.subscription.created", object })).status).toBe(500);
    expect(await planOf(person.id)).toBe("BASIC");
  });
});

describe("checkout", () => {
  it("opens Checkout for a first purchase and the portal afterwards", async () => {
    const calls: { url: string; body: URLSearchParams }[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      calls.push({ url: String(url), body: init!.body as URLSearchParams });
      return Response.json({ url: "https://stripe.example/page" });
    });
    const person = await fx.member();
    await fx.signInAs(person);

    expect(await fx.redirectOf(startPlanChange({ plan: "MEMBER" }))).toBe("https://stripe.example/page");
    expect(calls[0].url).toMatch(/checkout\/sessions$/);
    expect(calls[0].body.get("line_items[0][price]")).toBe("price_member");
    expect(calls[0].body.get("subscription_data[metadata][userId]")).toBe(person.id);

    await send({ type: "customer.subscription.created", object: subscription(person.id) });
    await fx.redirectOf(startPlanChange({ plan: "PREMIUM" }));
    expect(calls[1].url).toMatch(/billing_portal\/sessions$/);
  });

  it("does not allow the no-payment confirmation when Stripe is in charge", async () => {
    const person = await fx.member();
    await fx.signInAs(person);
    await expect(confirmLocalPlanChange({ plan: "PREMIUM" })).rejects.toThrow(/Stripe/);
    expect(await planOf(person.id)).toBe("BASIC");
  });
});

it("says payments aren't set up when Stripe refuses our key, but not when it is merely down", async () => {
  await fx.signInAs(await fx.member());
  const answer = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 401 }));
  expect(await startPlanChange({ plan: "MEMBER" })).toHaveProperty("setup.title");
  answer.mockResolvedValue(new Response("{}", { status: 500 }));
  await expect(startPlanChange({ plan: "MEMBER" })).rejects.toThrow("500");
});
