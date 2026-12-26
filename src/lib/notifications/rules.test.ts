import { describe, expect, it } from "vitest";

import { audienceWhere, matchReason } from "./audience";
import { createNotification } from "./factory";

const video = {
  id: "v1", title: "Tai Chi", categoryId: "c1", masterId: "m1", levelId: "l1",
  category: { name: "Balance" }, master: { name: "Ken Ryu" }, level: { name: "Level 2 — Confident" },
};
const follow = (patch: object) => ({ categoryId: null, masterId: null, levelId: null, ...patch });

describe("NOT-1 most specific reason wins", () => {
  it("prefers master, then level, then category, in any order", () => {
    const all = [follow({ categoryId: "c1" }), follow({ levelId: "l1" }), follow({ masterId: "m1" })];
    expect(matchReason(video, all)).toBe("New from Master Ken Ryu");
    expect(matchReason(video, [...all].reverse())).toBe("New from Master Ken Ryu");
    expect(matchReason(video, all.slice(0, 2))).toBe("New in Level 2 — Confident");
    expect(matchReason(video, all.slice(0, 1))).toBe("New in Balance");
  });
  it("ignores follows of something else", () => {
    expect(matchReason(video, [follow({ categoryId: "other" })])).toBeNull();
  });
  it("copes with a level name that does not start with “Level”", () => {
    const odd = { ...video, level: { name: "Foundations" } };
    expect(matchReason(odd, [follow({ categoryId: "c1" }), follow({ levelId: "l1" })])).toBe("New in Foundations");
  });
});

describe("notification factory", () => {
  it("keys a publish by video, so publishing again does not notify twice", () => {
    const made = createNotification({ type: "VIDEO_PUBLISHED", videoId: "v1" }, "evt1", "New in Balance");
    expect(made).toEqual({
      type: "VIDEO_PUBLISHED", videoId: "v1", title: null, reason: "New in Balance", dedupeKey: "video-published:v1",
    });
  });
  it("keys an update by event, so each separate change is told", () => {
    const made = createNotification({ type: "VIDEO_UPDATED", videoId: "v1", note: "Now free to watch" }, "evt2", "");
    expect(made).toMatchObject({ reason: "Now free to watch", dedupeKey: "video-updated:evt2" });
  });
  it("carries an announcement's own text", () => {
    const made = createNotification(
      { type: "ANNOUNCEMENT", announcementId: "a1", title: "Closed Monday", body: "Back Tuesday", audience: "ALL" },
      "evt3", "",
    );
    expect(made).toMatchObject({ videoId: null, title: "Closed Monday", reason: "Back Tuesday", dedupeKey: "announcement:a1" });
  });
});

it("NOT-3 announcement audiences never include staff or suspended accounts", () => {
  for (const [audience, value] of [["ALL"], ["PLAN", "PREMIUM"], ["CATEGORY", "c1"]] as const) {
    expect(audienceWhere(audience, value)).toMatchObject({ role: "MEMBER", suspendedAt: null });
  }
  expect(audienceWhere("PLAN", "PREMIUM")).toMatchObject({ plan: "PREMIUM" });
  expect(audienceWhere("CATEGORY", "c1")).toMatchObject({ follows: { some: { categoryId: "c1" } } });
});
