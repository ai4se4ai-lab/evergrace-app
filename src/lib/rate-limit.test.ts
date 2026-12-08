import { describe, expect, it } from "vitest";

import {
  decideMagicLinkRate,
  MAGIC_LINK_RATE_POLICY,
  MagicLinkRateLimitError,
  rateLimitMessage,
} from "./rate-limit";

const T0 = new Date("2026-12-08T12:00:00.000Z");
const at = (seconds: number) => new Date(T0.getTime() + seconds * 1000);

describe("decideMagicLinkRate", () => {
  it("uses 60 seconds between requests and 3 per 15 minutes", () => {
    expect(MAGIC_LINK_RATE_POLICY).toEqual({
      cooldownSeconds: 60,
      windowSeconds: 900,
      maxPerWindow: 3,
    });
  });

  it("allows the first request for an address", () => {
    expect(decideMagicLinkRate([], T0)).toEqual({ allowed: true });
  });

  it("blocks a second request inside the 60 second cooldown and says how long to wait", () => {
    expect(decideMagicLinkRate([T0], at(10))).toEqual({ allowed: false, retryAfterSeconds: 50 });
  });

  it("allows a request exactly when the cooldown ends", () => {
    expect(decideMagicLinkRate([T0], at(60))).toEqual({ allowed: true });
  });

  it("accepts requests at 0, 61 and 122 seconds, then blocks the fourth at 183 seconds", () => {
    expect(decideMagicLinkRate([], at(0)).allowed).toBe(true);
    expect(decideMagicLinkRate([at(0)], at(61)).allowed).toBe(true);
    expect(decideMagicLinkRate([at(0), at(61)], at(122)).allowed).toBe(true);

    // The window is full: the first request leaves it at 900 seconds.
    expect(decideMagicLinkRate([at(0), at(61), at(122)], at(183))).toEqual({
      allowed: false,
      retryAfterSeconds: 717,
    });
  });

  it("allows requests again once the oldest one leaves the window", () => {
    const issued = [at(0), at(61), at(122)];
    expect(decideMagicLinkRate(issued, at(899)).allowed).toBe(false);
    expect(decideMagicLinkRate(issued, at(900))).toEqual({ allowed: true });
  });

  it("ignores requests older than the window", () => {
    expect(decideMagicLinkRate([at(-5000), at(-4000), at(-3000)], T0)).toEqual({ allowed: true });
  });

  it("waits for the longer of the cooldown and the quota", () => {
    // Three requests, the latest only 5 seconds ago: the quota wait (the oldest
    // one leaves at 900 seconds) is longer than the 55 second cooldown left.
    const decision = decideMagicLinkRate([at(0), at(100), at(200)], at(205));
    expect(decision).toEqual({ allowed: false, retryAfterSeconds: 695 });
  });

  it("does not depend on the order the times are given in", () => {
    const shuffled = [at(122), at(0), at(61)];
    expect(decideMagicLinkRate(shuffled, at(183))).toEqual({
      allowed: false,
      retryAfterSeconds: 717,
    });
  });

  it("treats a time slightly in the future as now", () => {
    expect(decideMagicLinkRate([at(3)], T0)).toEqual({ allowed: false, retryAfterSeconds: 60 });
  });

  it("applies a custom policy", () => {
    const policy = { cooldownSeconds: 0, windowSeconds: 60, maxPerWindow: 1 };
    expect(decideMagicLinkRate([T0], at(30), policy)).toEqual({
      allowed: false,
      retryAfterSeconds: 30,
    });
    expect(decideMagicLinkRate([T0], at(60), policy)).toEqual({ allowed: true });
  });
});

describe("MagicLinkRateLimitError", () => {
  it("carries the wait time and a visitor-safe message", () => {
    const error = new MagicLinkRateLimitError(717);
    expect(error).toBeInstanceOf(Error);
    expect(error.retryAfterSeconds).toBe(717);
    expect(error.message).toBe(
      "Too many sign-in requests. Please wait about 12 minutes before trying again.",
    );
  });

  it("rounds up and uses the singular for one minute", () => {
    expect(rateLimitMessage(1)).toContain("about 1 minute before");
    expect(rateLimitMessage(60)).toContain("about 1 minute before");
    expect(rateLimitMessage(61)).toContain("about 2 minutes before");
  });

  it("does not mention accounts, so it reveals nothing about who is registered", () => {
    expect(rateLimitMessage(300).toLowerCase()).not.toMatch(/account|registered|exist|member/);
  });
});
