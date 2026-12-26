import { describe, expect, it } from "vitest";

import { addPeriod, planFromStripe, resolveDue, stripeStatus } from "./rules";

const d = (s: string) => new Date(s);

describe("BIL-2 / BIL-3 what happens when a period ends", () => {
  const sub = { provider: "local", plan: "PREMIUM" as const, pendingPlan: null, currentPeriodEnd: d("2026-01-31T00:00:00Z") };

  it("does nothing before the end", () => {
    expect(resolveDue(sub, d("2026-01-30T00:00:00Z"))).toEqual({ action: "none" });
  });
  it("renews when nothing is pending", () => {
    expect(resolveDue(sub, d("2026-01-31T00:00:00Z"))).toEqual({ action: "renew", plan: "PREMIUM" });
  });
  it("cancels, or moves to the cheaper plan", () => {
    expect(resolveDue({ ...sub, pendingPlan: "BASIC" }, d("2026-02-01T00:00:00Z"))).toEqual({ action: "cancel" });
    expect(resolveDue({ ...sub, pendingPlan: "MEMBER" }, d("2026-02-01T00:00:00Z"))).toEqual({ action: "renew", plan: "MEMBER" });
  });
  it("leaves Stripe and complimentary plans alone", () => {
    expect(resolveDue({ ...sub, provider: "stripe" }, d("2027-01-01T00:00:00Z"))).toEqual({ action: "none" });
    expect(resolveDue({ ...sub, provider: "comp", currentPeriodEnd: null }, d("2027-01-01T00:00:00Z"))).toEqual({ action: "none" });
  });
  it("a period is 30 days", () => {
    expect(addPeriod(d("2026-01-01T00:00:00Z"))).toEqual(d("2026-01-31T00:00:00Z"));
  });
});

describe("BIL-4 Stripe status", () => {
  it.each([["active", "ACTIVE"], ["trialing", "ACTIVE"], ["past_due", "PAST_DUE"], ["unpaid", "CANCELED"], ["canceled", "CANCELED"], ["incomplete", "CANCELED"], ["paused", "CANCELED"]])(
    "%s → %s", (from, to) => expect(stripeStatus(from)).toBe(to));
  it("maps a price to a plan, and an unknown price to nothing", () => {
    const prices = { member: "price_m", premium: "price_p" };
    expect(planFromStripe("price_p", prices)).toBe("PREMIUM");
    expect(planFromStripe("price_m", prices)).toBe("MEMBER");
    expect(planFromStripe("price_x", prices)).toBeNull();
    expect(planFromStripe(undefined, { member: undefined, premium: undefined })).toBeNull();
  });
});
