import { afterEach, describe, expect, it } from "vitest";

import {
  isSignInLocked,
  requiresAcknowledgement,
  requiresSafetyWarning,
  shouldNotifySavedMembers,
} from "./domain";
import { publishFlagChange, subscribeToFlagChanges, type FlagChange } from "./safety-flag-events";
import { safetyFlagSchema } from "./validation";

// Business rules BR-1 to BR-7 in final-project/business-rules.md.

describe("requiresSafetyWarning and requiresAcknowledgement (BR-1, BR-2)", () => {
  it("no flag: no warning, no acknowledgement", () => {
    expect(requiresSafetyWarning(null)).toBe(false);
    expect(requiresAcknowledgement(null)).toBe(false);
  });

  it("LOW: badge only, no warning", () => {
    expect(requiresSafetyWarning({ riskLevel: "LOW" })).toBe(false);
    expect(requiresAcknowledgement({ riskLevel: "LOW" })).toBe(false);
  });

  it("MODERATE: warning, no acknowledgement", () => {
    expect(requiresSafetyWarning({ riskLevel: "MODERATE" })).toBe(true);
    expect(requiresAcknowledgement({ riskLevel: "MODERATE" })).toBe(false);
  });

  it("HIGH: warning and acknowledgement", () => {
    expect(requiresSafetyWarning({ riskLevel: "HIGH" })).toBe(true);
    expect(requiresAcknowledgement({ riskLevel: "HIGH" })).toBe(true);
  });
});

describe("shouldNotifySavedMembers (BR-5)", () => {
  it("notifies when a flag becomes HIGH from no flag, LOW or MODERATE", () => {
    expect(shouldNotifySavedMembers(null, "HIGH")).toBe(true);
    expect(shouldNotifySavedMembers("LOW", "HIGH")).toBe(true);
    expect(shouldNotifySavedMembers("MODERATE", "HIGH")).toBe(true);
  });

  it("does not notify when HIGH is only edited, lowered or cleared", () => {
    expect(shouldNotifySavedMembers("HIGH", "HIGH")).toBe(false);
    expect(shouldNotifySavedMembers("HIGH", "MODERATE")).toBe(false);
    expect(shouldNotifySavedMembers("HIGH", null)).toBe(false);
  });

  it("does not notify for LOW or MODERATE", () => {
    expect(shouldNotifySavedMembers(null, "LOW")).toBe(false);
    expect(shouldNotifySavedMembers("LOW", "MODERATE")).toBe(false);
  });
});

describe("safetyFlagSchema (BR-3)", () => {
  it("accepts a HIGH flag with a note", () => {
    const result = safetyFlagSchema.safeParse({
      videoId: "v1",
      riskLevel: "HIGH",
      note: "Use a mat and keep a chair close.",
    });
    expect(result.success).toBe(true);
  });

  it("accepts LOW with no note", () => {
    expect(safetyFlagSchema.safeParse({ videoId: "v1", riskLevel: "LOW" }).success).toBe(true);
  });

  it("rejects a risk level that is not LOW, MODERATE or HIGH", () => {
    expect(safetyFlagSchema.safeParse({ videoId: "v1", riskLevel: "EXTREME", note: "x".repeat(20) }).success).toBe(false);
  });

  it("rejects MODERATE or HIGH without a real note", () => {
    expect(safetyFlagSchema.safeParse({ videoId: "v1", riskLevel: "MODERATE", note: "" }).success).toBe(false);
    expect(safetyFlagSchema.safeParse({ videoId: "v1", riskLevel: "HIGH", note: "   careful " }).success).toBe(false);
  });
});

describe("publishFlagChange (Observer, BR-5 and BR-7)", () => {
  const change: FlagChange = {
    videoId: "v1",
    previousLevel: "MODERATE",
    newLevel: "HIGH",
    note: "Fall risk.",
    changedById: "admin-1",
  };
  const cleanups: (() => void)[] = [];
  afterEach(() => cleanups.splice(0).forEach((stop) => stop()));

  it("calls every subscribed observer once with the change", async () => {
    const seenA: FlagChange[] = [];
    const seenB: FlagChange[] = [];
    cleanups.push(subscribeToFlagChanges((c) => void seenA.push(c)));
    cleanups.push(subscribeToFlagChanges((c) => void seenB.push(c)));

    await publishFlagChange(change);

    expect(seenA).toEqual([change]);
    expect(seenB).toEqual([change]);
  });

  it("keeps going when one observer fails", async () => {
    const seen: FlagChange[] = [];
    const original = console.error;
    console.error = () => {};
    cleanups.push(() => (console.error = original));
    cleanups.push(
      subscribeToFlagChanges(() => {
        throw new Error("notification service down");
      }),
    );
    cleanups.push(subscribeToFlagChanges((c) => void seen.push(c)));

    await publishFlagChange(change);

    expect(seen).toHaveLength(1);
  });

  it("stops calling an observer after it unsubscribes", async () => {
    const seen: FlagChange[] = [];
    const stop = subscribeToFlagChanges((c) => void seen.push(c));
    stop();

    await publishFlagChange(change);

    expect(seen).toHaveLength(0);
  });
});

describe("isSignInLocked (BR-6)", () => {
  const now = new Date("2026-12-01T10:00:00Z");
  const minutesAgo = (m: number) => new Date(now.getTime() - m * 60_000);

  it("is open with no failures or fewer than 5", () => {
    expect(isSignInLocked(undefined, now)).toBe(false);
    expect(isSignInLocked({ failures: 4, lastFailureAt: minutesAgo(1) }, now)).toBe(false);
  });

  it("locks after 5 failures", () => {
    expect(isSignInLocked({ failures: 5, lastFailureAt: minutesAgo(1) }, now)).toBe(true);
  });

  it("opens again 15 minutes after the last failure", () => {
    expect(isSignInLocked({ failures: 5, lastFailureAt: minutesAgo(14) }, now)).toBe(true);
    expect(isSignInLocked({ failures: 5, lastFailureAt: minutesAgo(15) }, now)).toBe(false);
  });
});
