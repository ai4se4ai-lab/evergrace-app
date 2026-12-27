import { expect, it } from "vitest";

import { postState, publicationTime } from "./journal";

const now = new Date("2026-12-26T15:00:00Z");
const past = new Date("2026-12-01T09:30:00Z");
const later = new Date("2027-01-15T00:00:00Z");

it("is a draft without a date, scheduled before it, and published from it on", () => {
  expect([null, later, now, past].map((publishedAt) => postState({ publishedAt }, now))).toEqual([
    "DRAFT", "SCHEDULED", "PUBLISHED", "PUBLISHED",
  ]);
});

it("keeps the time of a published post unless the day changes", () => {
  expect(publicationTime("", past, now)).toBe(past);
  expect(publicationTime("2026-12-01", past, now)).toBe(past);
  expect(publicationTime("2026-11-30", past, now).toISOString()).toBe("2026-11-30T00:00:00.000Z");
});

it("publishes now when no day, or today, is chosen", () => {
  expect(publicationTime("", null, now)).toBe(now);
  expect(publicationTime("", later, now)).toBe(now);
  expect(publicationTime("2026-12-26", null, now)).toBe(now);
  expect(publicationTime("2027-01-15", null, now)).toEqual(later);
});
