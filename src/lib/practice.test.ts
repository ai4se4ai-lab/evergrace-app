import { describe, expect, it } from "vitest";

import { change, creditedSeconds, localDay, normalizeTimezone, streakFromDays, weeklyMinutes } from "./practice";

const t = (s: string) => new Date(s);

describe("PRA-1 only time actually played is credited", () => {
  it("credits what the player reports when wall-clock time supports it", () => {
    expect(creditedSeconds(10, t("2026-01-01T00:00:00Z"), t("2026-01-01T00:00:10Z"))).toBe(10);
  });
  it("caps a claim that exceeds the time elapsed, allowing for 1.5x speed", () => {
    expect(creditedSeconds(600, t("2026-01-01T00:00:00Z"), t("2026-01-01T00:00:10Z"))).toBe(20);
  });
  it("caps a single first report at one heartbeat's worth", () => {
    expect(creditedSeconds(5000, null, t("2026-01-01T00:00:00Z"))).toBe(30);
  });
  it("caps a report after a long pause the same way", () => {
    expect(creditedSeconds(5000, t("2026-01-01T00:00:00Z"), t("2026-01-02T00:00:00Z"))).toBe(30);
  });
  it("never goes negative", () => {
    expect(creditedSeconds(-5, null, t("2026-01-01T00:00:00Z"))).toBe(0);
  });
});

describe("PRA-2 days belong to the member's time zone", () => {
  it("puts an evening session on the local date", () => {
    // 8pm on the 1st in Vancouver is already the 2nd in UTC.
    expect(localDay(t("2026-03-02T04:00:00Z"), "America/Vancouver")).toBe("2026-03-01");
    expect(localDay(t("2026-03-02T04:00:00Z"), "UTC")).toBe("2026-03-02");
  });
  it("falls back to UTC for a name the runtime does not know", () => {
    expect(normalizeTimezone("Mars/Olympus")).toBe("UTC");
    expect(normalizeTimezone(undefined)).toBe("UTC");
    expect(normalizeTimezone("America/Vancouver")).toBe("America/Vancouver");
  });
  it("counts consecutive days, with yesterday as grace", () => {
    expect(streakFromDays(["2026-03-01", "2026-03-02", "2026-03-03"], "2026-03-03")).toBe(3);
    expect(streakFromDays(["2026-03-01", "2026-03-02"], "2026-03-03")).toBe(2);
    expect(streakFromDays(["2026-03-01"], "2026-03-03")).toBe(0);
    expect(streakFromDays(["2026-02-28", "2026-03-01"], "2026-03-01")).toBe(2);
    expect(streakFromDays([], "2026-03-01")).toBe(0);
  });
  it("buckets the last eight weeks, ending today", () => {
    const weeks = weeklyMinutes(
      [
        { day: "2026-03-03", seconds: 600 },
        { day: "2026-02-25", seconds: 60 },
        { day: "2026-02-24", seconds: 120 },
        { day: "2020-01-01", seconds: 9999 },
      ],
      "2026-03-03",
    );
    expect(weeks).toHaveLength(8);
    expect(weeks[7]).toEqual({ week: "Feb 25", minutes: 11 });
    expect(weeks[6].minutes).toBe(2);
    expect(weeks.reduce((sum, w) => sum + w.minutes, 0)).toBe(13);
  });
});

it("compares this week with last week in words", () => {
  expect(change(30, 10)).toBe("20 more than last week");
  expect(change(10, 30)).toBe("20 fewer than last week");
  expect(change(10, 10)).toBe("The same as last week");
  expect(change(0, 0)).toBe("None last week either");
});
