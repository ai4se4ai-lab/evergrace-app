import { describe, expect, it } from "vitest";

import {
  BasicPlaybackGate,
  createPlaybackGate,
  IntensityWarningDecorator,
  PLAYBACK_NOTICE_VERSIONS,
  PremiumNoticeDecorator,
  validatePlaybackAcknowledgements,
} from "./playback-gate";

const gentleFree = { intensity: "GENTLE", access: "FREE" } as const;
const moderateFree = { intensity: "MODERATE", access: "FREE" } as const;
const gentlePremium = { intensity: "GENTLE", access: "PREMIUM" } as const;
const moderatePremium = { intensity: "MODERATE", access: "PREMIUM" } as const;

const member = { plan: "MEMBER" } as const;
const premiumMember = { plan: "PREMIUM" } as const;
const { intensity, premium } = PLAYBACK_NOTICE_VERSIONS;

describe("playback gate", () => {
  it("allows a signed-out viewer to play a gentle free video", () => {
    const gate = createPlaybackGate(gentleFree, null);
    expect(gate.canPlay()).toBe(true);
    expect(gate.getRequiredNotices()).toEqual([]);
  });

  it("requires the intensity notice for a moderate free video", () => {
    const gate = createPlaybackGate(moderateFree, member);
    expect(gate.canPlay()).toBe(false);
    expect(gate.getRequiredNotices()).toEqual([intensity]);
  });

  it("requires a signed-out viewer to sign in before acknowledging a notice", () => {
    const gate = createPlaybackGate(moderateFree, null, [intensity]);
    expect(gate.canPlay()).toBe(false);
    expect(gate.getRequiredNotices()).toEqual([intensity]);
  });

  it("requires the Premium notice for a gentle Premium video", () => {
    const gate = createPlaybackGate(gentlePremium, premiumMember);
    expect(gate.canPlay()).toBe(false);
    expect(gate.getRequiredNotices()).toEqual([premium]);
  });

  it("requires both notices for a moderate Premium video", () => {
    const gate = createPlaybackGate(moderatePremium, premiumMember);
    expect(gate.canPlay()).toBe(false);
    expect(gate.getRequiredNotices()).toEqual([intensity, premium]);
  });

  it("keeps playback blocked with only one acknowledgement", () => {
    const gate = createPlaybackGate(moderatePremium, premiumMember, [intensity]);
    expect(gate.canPlay()).toBe(false);
    expect(gate.getRequiredNotices()).toEqual([premium]);
  });

  it("allows an eligible viewer to play after both acknowledgements", () => {
    const gate = createPlaybackGate(moderatePremium, premiumMember, [intensity, premium]);
    expect(gate.canPlay()).toBe(true);
    expect(gate.getRequiredNotices()).toEqual([]);
  });

  it("keeps a viewer without tier access blocked even with both acknowledgements", () => {
    expect(createPlaybackGate(moderatePremium, member, [intensity, premium]).canPlay()).toBe(false);
  });

  it("requires a fresh acknowledgement only for the revised notice", () => {
    const gate = createPlaybackGate(moderatePremium, premiumMember, ["intensity-v0", premium]);
    expect(gate.canPlay()).toBe(false);
    expect(gate.getRequiredNotices()).toEqual([intensity]);
  });

  it("applies both rules regardless of decorator order", () => {
    const basic = new BasicPlaybackGate(moderatePremium, premiumMember);
    const premiumGate = new PremiumNoticeDecorator(basic, moderatePremium, []);
    const reversed = new IntensityWarningDecorator(premiumGate, moderatePremium, []);
    const gate = createPlaybackGate(moderatePremium, premiumMember);

    expect(reversed.canPlay()).toBe(gate.canPlay());
    expect(new Set(reversed.getRequiredNotices())).toEqual(new Set(gate.getRequiredNotices()));
  });
});

describe("playback acknowledgement validation", () => {
  it("accepts one or both applicable versions and deduplicates repeats", () => {
    expect(validatePlaybackAcknowledgements(moderatePremium, premiumMember, [intensity])).toEqual([
      intensity,
    ]);
    expect(
      validatePlaybackAcknowledgements(moderatePremium, premiumMember, [intensity, premium, premium]),
    ).toEqual([intensity, premium]);
  });

  it("rejects the whole submission when it includes an outdated notice", () => {
    expect(
      validatePlaybackAcknowledgements(moderatePremium, premiumMember, ["intensity-v0", premium]),
    ).toBeNull();
  });

  it("rejects a current notice that does not apply to the video", () => {
    expect(validatePlaybackAcknowledgements(gentlePremium, premiumMember, [intensity])).toBeNull();
  });

  it("rejects acknowledgements without sign-in or tier access", () => {
    expect(validatePlaybackAcknowledgements(moderateFree, null, [intensity])).toBeNull();
    expect(validatePlaybackAcknowledgements(moderatePremium, member, [premium])).toBeNull();
  });

  it("rejects an empty acknowledgement submission", () => {
    expect(validatePlaybackAcknowledgements(moderatePremium, premiumMember, [])).toBeNull();
  });
});
