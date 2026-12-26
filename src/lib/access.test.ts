import { describe, expect, it } from "vitest";

import { evaluateAccess, type AccessVideo, type AccessViewer } from "./access";
import { ACCESS_LEVELS, PLANS } from "./domain";

const NOW = new Date("2026-06-01T12:00:00Z");
const later = new Date("2026-06-05T12:00:00Z");
const video = (patch: Partial<AccessVideo> = {}): AccessVideo => ({
  access: "FREE",
  intensity: "GENTLE",
  earlyAccessUntil: null,
  ...patch,
});
const viewer = (patch: Partial<AccessViewer> = {}): AccessViewer => ({
  plan: "BASIC",
  role: "MEMBER",
  track: "ACTIVE",
  intensityClearedAt: null,
  ...patch,
});

describe("ACC-1 plan policy", () => {
  it("allows a plan at or above the tier, and nothing below", () => {
    for (const [p, plan] of PLANS.entries()) {
      for (const [a, access] of ACCESS_LEVELS.entries()) {
        expect(evaluateAccess(video({ access }), viewer({ plan }), NOW).allowed).toBe(p >= a);
      }
    }
  });

  it("treats a signed-out visitor as Basic", () => {
    expect(evaluateAccess(video(), null, NOW).allowed).toBe(true);
    expect(evaluateAccess(video({ access: "MEMBERS" }), null, NOW)).toMatchObject({
      allowed: false,
      reason: "PLAN",
      requiredPlan: "MEMBER",
    });
  });

  it("lets staff preview everything", () => {
    const locked = video({ access: "PREMIUM", intensity: "MODERATE", earlyAccessUntil: later });
    expect(evaluateAccess(locked, viewer({ role: "ADMIN", track: "SEATED" }), NOW).allowed).toBe(true);
  });
});

describe("ACC-2 early access", () => {
  const early = video({ access: "MEMBERS", earlyAccessUntil: later });

  it("is Premium-only during the window, and says when it opens", () => {
    expect(evaluateAccess(early, viewer({ plan: "MEMBER" }), NOW)).toEqual({
      allowed: false,
      reason: "EARLY_ACCESS",
      requiredPlan: "PREMIUM",
      opensAt: later,
    });
    expect(evaluateAccess(early, viewer({ plan: "PREMIUM" }), NOW).allowed).toBe(true);
  });

  it("opens to its own tier when the window ends", () => {
    expect(evaluateAccess(early, viewer({ plan: "MEMBER" }), later).allowed).toBe(true);
    expect(evaluateAccess(early, viewer({ plan: "BASIC" }), later)).toMatchObject({ reason: "PLAN" });
  });

  it("does not promise a date to someone whose plan will not cover it then either", () => {
    expect(evaluateAccess(early, viewer({ plan: "BASIC" }), NOW)).toMatchObject({
      reason: "PLAN",
      requiredPlan: "PREMIUM",
    });
  });
});

describe("ACC-3 safety", () => {
  const moderate = video({ intensity: "MODERATE" });

  it("holds Moderate videos for the Seated track until cleared", () => {
    expect(evaluateAccess(moderate, viewer({ track: "SEATED" }), NOW)).toMatchObject({
      allowed: false,
      reason: "SAFETY",
    });
    expect(
      evaluateAccess(moderate, viewer({ track: "SEATED", intensityClearedAt: NOW }), NOW).allowed,
    ).toBe(true);
  });

  it("does not affect other tracks, members without a track, or gentle videos", () => {
    expect(evaluateAccess(moderate, viewer({ track: "SUPPORTED" }), NOW).allowed).toBe(true);
    expect(evaluateAccess(moderate, viewer({ track: null }), NOW).allowed).toBe(true);
    expect(evaluateAccess(video(), viewer({ track: "SEATED" }), NOW).allowed).toBe(true);
  });

  it("reports the plan first: no point clearing a video you cannot open", () => {
    const both = video({ access: "PREMIUM", intensity: "MODERATE" });
    expect(evaluateAccess(both, viewer({ track: "SEATED" }), NOW)).toMatchObject({ reason: "PLAN" });
  });
});
