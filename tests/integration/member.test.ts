import { beforeEach, describe, expect, it, vi } from "vitest";

import * as member from "@/actions/member";
import { savePreferences } from "@/actions/preferences";
import { DELETE as unfollow, POST as follow } from "@/app/api/follow/route";
import { POST as mood } from "@/app/api/mood/route";
import { PATCH as progress } from "@/app/api/progress/route";
import { getViewer, saveCheckIn } from "@/lib/auth";
import { parseCatalogFilters } from "@/lib/catalog";
import { prisma } from "@/lib/db";
import { getCatalog, getDashboardData, getVideoDetail } from "@/lib/queries";
import * as fx from "../setup/fixtures";

beforeEach(async () => {
  vi.useRealTimers();
  await fx.reset();
});
const viewer = async () => (await getViewer())!;
const json = (body: object, method = "POST") => fx.http("/api", { method, body: JSON.stringify(body) });

describe("PRA-1 progress", () => {
  const report = (videoId: string, played: number, position: number) =>
    member.recordProgress({ videoId, played, position, timezone: "America/Vancouver" });

  it("counts time played, not where the playhead was dragged", async () => {
    const [person, clip] = [await fx.member(), await fx.video({ duration: 600 })];
    await fx.signInAs(person);
    await report(clip.id, 0, 590);
    expect(await prisma.progress.findFirst()).toMatchObject({ secondsWatched: 0, percent: 0, positionSeconds: 590 });
    await prisma.progress.updateMany({ data: { lastHeartbeatAt: new Date(Date.now() - 10_000) } });
    await report(clip.id, 10, 20);
    expect(await prisma.progress.findFirst()).toMatchObject({ secondsWatched: 10, positionSeconds: 20 });
    expect(await prisma.user.findUnique({ where: { id: person.id } })).toMatchObject({ timezone: "America/Vancouver" });
  });

  it("does not believe an impossible claim", async () => {
    const clip = await fx.video({ duration: 600 });
    await fx.signInAs(await fx.member());
    await report(clip.id, 80_000, 0);
    expect((await prisma.progress.findFirstOrThrow()).secondsWatched).toBe(30);
  });

  it("counts reports that arrive together only once", async () => {
    const clip = await fx.video({ duration: 600 });
    await fx.signInAs(await fx.member());
    await Promise.all(Array.from({ length: 6 }, () => report(clip.id, 10, 10)));
    const row = await prisma.progress.findFirstOrThrow();
    expect(row.secondsWatched).toBeLessThanOrEqual(12);
    const day = await prisma.practiceDay.findFirstOrThrow();
    expect(day.seconds).toBe(row.secondsWatched);
  });
});

describe("ACC-4 locked videos accept no activity", () => {
  it("refuses progress and lesson ticks, and gives no playable address", async () => {
    const clip = await fx.video({ access: "PREMIUM", sourceUrl: "https://cdn.example/secret.mp4" });
    const chapter = await prisma.chapter.create({ data: { videoId: clip.id, title: "One", order: 0 } });
    const lesson = await prisma.lesson.create({ data: { chapterId: chapter.id, title: "L", duration: 60, order: 0 } });
    await fx.signInAs(await fx.member({ plan: "MEMBER" }));

    expect((await progress(json({ videoId: clip.id, played: 5, position: 5 }, "PATCH"))).status).toBe(403);
    expect((await member.setLessonComplete({ lessonId: lesson.id, complete: true })).ok).toBe(false);
    const detail = await getVideoDetail(clip.slug, await viewer());
    expect(detail).toMatchObject({ playback: null, lock: { reason: "PLAN", requiredPlan: "PREMIUM" } });
    expect(JSON.stringify(detail)).not.toContain("secret.mp4");
    const page = await getCatalog(parseCatalogFilters({}), await viewer());
    expect(JSON.stringify(page)).not.toContain("secret.mp4");
  });
});

describe("ACC-3 the Seated safety hold", () => {
  const answers = { mobility: "seated", surgery: "no", dizzy: "rarely", joints: "none" } as const;

  it("lifts when the member confirms, and returns when they retake the check-in", async () => {
    const clip = await fx.video({ intensity: "MODERATE", sourceUrl: "https://cdn.example/a.mp4" });
    const person = await fx.member();
    await saveCheckIn(person.id, answers);
    await fx.signInAs(person);
    const lock = async () => (await getVideoDetail(clip.id, await viewer()))!.lock?.reason ?? null;

    expect(await lock()).toBe("SAFETY");
    await member.confirmSafety();
    expect(await lock()).toBeNull();
    await saveCheckIn(person.id, answers);
    expect(await lock()).toBe("SAFETY");
  });
});

describe("following", () => {
  it("is a paid feature, safe to repeat, and can always be undone", async () => {
    const person = await fx.member();
    const target = { kind: "CATEGORY", targetId: (await fx.category()).id };
    expect((await follow(json(target))).status).toBe(401);
    await fx.signInAs(person);
    expect((await follow(json(target))).status).toBe(403);

    await prisma.user.update({ where: { id: person.id }, data: { plan: "MEMBER" } });
    const results = await Promise.all([1, 2, 3].map(() => follow(json(target))));
    expect(results.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(await prisma.follow.count()).toBe(1);

    await prisma.user.update({ where: { id: person.id }, data: { plan: "BASIC" } });
    expect((await unfollow(json(target, "DELETE"))).status).toBe(200);
    expect(await prisma.follow.count()).toBe(0);
    expect((await follow(json({ kind: "NONSENSE", targetId: "x" }))).status).toBe(400);
  });

  it("covers instructors and levels, and refuses one that no longer exists", async () => {
    await fx.signInAs(await fx.member({ plan: "PREMIUM" }));
    const set = (kind: string, targetId: string) => member.setFollow({ kind, targetId, following: true });
    expect((await set("MASTER", (await fx.master()).id)).ok).toBe(true);
    expect((await set("LEVEL", (await fx.level()).id)).ok).toBe(true);
    expect((await set("MASTER", "gone")).ok).toBe(false);
  });
});

describe("saved videos, mood, lessons and preferences", () => {
  it("keeps the three lists apart and forgets on request", async () => {
    const [clip, draft] = [await fx.video(), await fx.video({ status: "DRAFT" })];
    await fx.signInAs(await fx.member());
    const save = (kind: string, saved = true, videoId = clip.id) => member.setSavedVideo({ videoId, kind, saved });
    await Promise.all([save("liked"), save("liked"), save("favorite")]);
    expect(await prisma.savedVideo.count()).toBe(2);
    await save("liked", false);
    expect(await prisma.savedVideo.findMany()).toMatchObject([{ kind: "favorite" }]);
    expect((await save("liked", true, draft.id)).ok).toBe(false);
  });

  it("records mood from 1 to 5 only", async () => {
    await fx.signInAs(await fx.member());
    expect((await mood(json({ score: 4 }))).status).toBe(200);
    expect((await mood(json({ score: 9 }))).status).toBe(400);
    expect((await getDashboardData(await viewer())).mood).toBe(4);
  });

  it("ticks and unticks a lesson", async () => {
    const clip = await fx.video();
    const chapter = await prisma.chapter.create({ data: { videoId: clip.id, title: "One", order: 0 } });
    const lesson = await prisma.lesson.create({ data: { chapterId: chapter.id, title: "L", duration: 60, order: 0 } });
    await fx.signInAs(await fx.member());
    const tick = (complete: boolean) => member.setLessonComplete({ lessonId: lesson.id, complete });
    await tick(true);
    await tick(true);
    expect((await getDashboardData(await viewer())).stats.lessonsComplete).toBe(1);
    await tick(false);
    expect((await getDashboardData(await viewer())).stats.lessonsComplete).toBe(0);
  });

  it("keeps accessibility choices with the account", async () => {
    const person = await fx.member();
    await fx.signInAs(person);
    await savePreferences({ textSize: "24", highContrast: true, readAloud: false, theme: "dark" });
    const saved = await prisma.user.findUniqueOrThrow({ where: { id: person.id } });
    expect(JSON.parse(saved.preferences)).toMatchObject({ textSize: "24", theme: "dark" });
  });
});

describe("PRA-2 the dashboard", () => {
  it("works out streak, minutes and focus from the daily log, in the member's time zone", async () => {
    const [balance, breathing] = [await fx.category("Balance"), await fx.category("Breathing")];
    const [a, b] = [await fx.video({ categoryId: balance.id }), await fx.video({ categoryId: breathing.id })];
    const person = await fx.member({ timezone: "Pacific/Kiritimati" });
    // Already tomorrow in Kiritimati, 14 hours ahead of UTC.
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Pacific/Kiritimati" }).format(new Date());
    const day = (back: number) => new Date(new Date(`${today}T00:00:00Z`).getTime() - back * 86_400_000);
    await prisma.practiceDay.createMany({
      data: [
        { userId: person.id, videoId: a.id, day: day(0), seconds: 540 },
        { userId: person.id, videoId: b.id, day: day(0), seconds: 60 },
        { userId: person.id, videoId: a.id, day: day(1), seconds: 300 },
        { userId: person.id, videoId: a.id, day: day(3), seconds: 300 },
      ],
    });
    await fx.signInAs(person);
    const data = await getDashboardData(await viewer());
    expect(data.stats.streak).toBe(2);
    expect(data.weeklyMinutes.at(-1)!.minutes).toBe(20);
    expect(data.focusBreakdown[0]).toMatchObject({ label: "Balance", minutes: 19, percent: 95 });
  });

  it("suggests only something the member can play", async () => {
    await fx.video({ access: "PREMIUM" });
    const free = await fx.video({ access: "FREE" });
    await fx.signInAs(await fx.member());
    expect((await getDashboardData(await viewer())).suggested?.id).toBe(free.id);
  });
});

describe("CAT-1 the library", () => {
  const titles = async (query: Record<string, string>) =>
    (await getCatalog(parseCatalogFilters(query), null)).videos.map((v) => v.title);

  async function shelves() {
    const [balance, safety, ken, roots] = [
      await fx.category("Balance"), await fx.category("Safety"), await fx.master("Ken Ryu"), await fx.level("Roots"),
    ];
    await fx.video({ title: "Alpha", categoryId: balance.id, masterId: ken.id, duration: 300, access: "FREE", publishedAt: new Date(3) });
    await fx.video({ title: "Bravo", categoryId: balance.id, levelId: roots.id, duration: 700, access: "MEMBERS", stance: "SUPPORTED", publishedAt: new Date(2) });
    await fx.video({ title: "Charlie", categoryId: safety.id, duration: 1200, access: "PREMIUM", intensity: "MODERATE", stance: "FREE_STANDING", summary: "Falls 100% safely", publishedAt: new Date(1) });
    await fx.video({ title: "Hidden", categoryId: balance.id, status: "DRAFT" });
    return { roots };
  }

  it("filters by each facet, and by several together", async () => {
    const { roots } = await shelves();
    const cases: [Record<string, string>, string[]][] = [
      [{}, ["Alpha", "Bravo", "Charlie"]],
      [{ focus: "Balance" }, ["Alpha", "Bravo"]],
      [{ focus: "Seated" }, ["Alpha"]],
      [{ intensity: "MODERATE" }, ["Charlie"]],
      [{ stance: "SUPPORTED" }, ["Bravo"]],
      [{ master: "Ken Ryu" }, ["Alpha"]],
      [{ level: roots.id }, ["Bravo"]],
      [{ access: "MEMBERS" }, ["Bravo"]],
      [{ length: "short" }, ["Alpha"]],
      [{ length: "long" }, ["Charlie"]],
      [{ q: "KEN" }, ["Alpha"]],
      [{ q: "100%" }, ["Charlie"]],
      [{ q: "hidden" }, []],
      [{ focus: "Balance", length: "medium" }, ["Bravo"]],
      [{ intensity: "WILD", page: "-4" }, ["Alpha", "Bravo", "Charlie"]],
    ];
    for (const [query, expected] of cases) {
      expect(await titles({ sort: "title", ...query }), JSON.stringify(query)).toEqual(expected);
    }
  });

  it("sorts by date, length, name and practice", async () => {
    await shelves();
    const popular = await prisma.video.findFirstOrThrow({ where: { title: "Bravo" } });
    await prisma.progress.create({ data: { userId: (await fx.member()).id, videoId: popular.id } });
    expect(await titles({ sort: "newest" })).toEqual(["Alpha", "Bravo", "Charlie"]);
    expect(await titles({ sort: "shortest" })).toEqual(["Alpha", "Bravo", "Charlie"]);
    expect((await titles({ sort: "popular" }))[0]).toBe("Bravo");
  });

  it("pages without repeating or losing a video", async () => {
    const shelf = await fx.category();
    for (let i = 0; i < 30; i += 1) await fx.video({ categoryId: shelf.id });
    const pages = await Promise.all(["1", "2", "3"].map((page) => getCatalog(parseCatalogFilters({ page }), null)));
    expect(pages.map((p) => p.videos.length)).toEqual([12, 12, 6]);
    expect(new Set(pages.flatMap((p) => p.videos.map((v) => v.id))).size).toBe(30);
    expect((await getCatalog(parseCatalogFilters({ page: "99" }), null)).page).toBe(3);
  });

  it("shows each plan exactly what it may watch (ACC-1, ACC-2)", async () => {
    for (const access of ["FREE", "MEMBERS", "PREMIUM"]) await fx.video({ title: access, access });
    await fx.video({ title: "EARLY", access: "MEMBERS", earlyAccessUntil: new Date(Date.now() + 86_400_000) });
    const open = async () =>
      (await getCatalog(parseCatalogFilters({ sort: "title" }), await getViewer())).videos
        .filter((v) => !v.lock).map((v) => v.title);

    expect(await open()).toEqual(["FREE"]);
    for (const [plan, expected] of [
      ["BASIC", ["FREE"]],
      ["MEMBER", ["FREE", "MEMBERS"]],
      ["PREMIUM", ["EARLY", "FREE", "MEMBERS", "PREMIUM"]],
    ] as const) {
      await fx.signInAs(await fx.member({ plan }));
      expect(await open()).toEqual(expected);
    }
    await prisma.video.updateMany({ where: { title: "EARLY" }, data: { earlyAccessUntil: new Date(0) } });
    await fx.signInAs(await fx.member({ plan: "MEMBER" }));
    expect(await open()).toContain("EARLY");
  });
});
