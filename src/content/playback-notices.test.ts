import { describe, expect, it } from "vitest";

import { PLAYBACK_NOTICE_VERSIONS } from "@/lib/playback-gate";

import { PLAYBACK_NOTICE_COPY, getPlaybackNoticeCopy } from "./playback-notices";

describe("playback notice copy", () => {
  it("has a label and body for every notice version the gate can require", () => {
    for (const version of Object.values(PLAYBACK_NOTICE_VERSIONS)) {
      const copy = getPlaybackNoticeCopy(version);
      expect(copy).toBe(PLAYBACK_NOTICE_COPY[version]);
      expect(copy.label.trim()).not.toBe("");
      expect(copy.body.trim()).not.toBe("");
    }
  });

  it("names the intensity in the intensity notice", () => {
    expect(getPlaybackNoticeCopy(PLAYBACK_NOTICE_VERSIONS.intensity).label).toMatch(/intensity/i);
  });

  it("falls back to a generic notice for an unknown version instead of breaking", () => {
    const copy = getPlaybackNoticeCopy("unknown-v9");
    expect(copy.label).toBe("Safety notice");
    expect(copy.body.trim()).not.toBe("");
  });
});
