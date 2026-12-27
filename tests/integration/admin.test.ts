import { PDFDocument } from "pdf-lib";
import { beforeEach, describe, expect, it, vi } from "vitest";

import * as admin from "@/actions/admin";
import * as calendar from "@/actions/admin-calendar";
import * as content from "@/actions/admin-content";
import * as people from "@/actions/admin-people";
import * as videos from "@/actions/admin-video";
import { GET as exportReport } from "@/app/api/admin/export/[report]/route";
import { POST as cron } from "@/app/api/cron/recompute-status/route";
import { GET as feed } from "@/app/blog/feed.xml/route";
import { GET as health } from "@/app/api/health/route";
import { prisma } from "@/lib/db";
import { getAdminOverview } from "@/lib/overview";
import { getMemberDetail, getReportSummary, getRoster, getVideoForEdit } from "@/lib/queries";
import { getComingUp, getSchedule } from "@/lib/schedule";
import { quickSearch } from "@/lib/search";
import { pruneExpired } from "@/lib/worker";
import { getViewer } from "@/lib/auth";
import * as fx from "../setup/fixtures";

beforeEach(async () => {
  await fx.reset();
  await fx.signInAs(await fx.staff());
});

describe("every staff action refuses everyone else", () => {
  const actions = { ...admin, ...calendar, ...content, ...people, ...videos } as Record<string, (...args: unknown[]) => Promise<unknown>>;

  it.each(Object.keys(actions))("%s", async (name) => {
    await fx.signInAs(null);
    await expect(actions[name]("x", 1)).rejects.toThrow(/signed in/);
    await fx.signInAs(await fx.member({ plan: "PREMIUM" }));
    await expect(actions[name]("x", 1)).rejects.toThrow(/Administrator/);
  });
});

describe("ADM-1 exports", () => {
  const get = async (report: string, query = "") => {
    const response = await exportReport(fx.http(`/api/admin/export/${report}?${query}`), {
      params: Promise.resolve({ report }),
    });
    return response;
  };

  it("limits the video list by status, and refuses a status that doesn’t exist", async () => {
    await fx.video({ title: "Out now", status: "PUBLISHED" });
    await fx.video({ title: "Not yet", status: "DRAFT" });
    const csv = await (await get("videos", "format=csv&status=DRAFT")).text();
    expect(csv).toContain("Not yet");
    expect(csv).not.toContain("Out now");
    expect((await get("videos", "status=NOPE")).status).toBe(400);
    expect((await get("members", "status=DRAFT")).status).toBe(400);
  });

  it("matches the filtered view, in CSV and PDF", async () => {
    await fx.member({ name: "Margaret Ellison", plan: "PREMIUM" });
    await fx.member({ name: "Harold, Weiss" });
    const csv = await (await get("members", "format=csv&plan=PREMIUM")).text();
    expect(csv).toContain("Margaret Ellison");
    expect(csv).not.toContain("Harold");
    expect(await (await get("members", "format=csv")).text()).toContain('"Harold, Weiss"');

    const response = await get("progress", "name=margaret");
    expect(response.headers.get("content-disposition")).toContain("evergrace-progress.pdf");
    const pdf = await PDFDocument.load(await response.arrayBuffer());
    expect(pdf.getPageCount()).toBe(1);
  });

  it("copes with many rows and names from any script", async () => {
    await prisma.user.createMany({
      data: Array.from({ length: 120 }, (_, i) => ({ email: `m${i}@example.com`, name: `Łucja Ωmega Ким ${i} 李` })),
    });
    const pdf = await PDFDocument.load(await (await get("members")).arrayBuffer());
    expect(pdf.getPageCount()).toBeGreaterThan(3);
  });

  it("cannot smuggle a formula into a spreadsheet", async () => {
    await fx.member({ name: "=HYPERLINK(1)" });
    expect(await (await get("members", "format=csv")).text()).toContain("'=HYPERLINK(1)");
  });

  it("is for staff, records member exports, and refuses nonsense", async () => {
    await get("members");
    expect(await prisma.auditLog.findMany()).toMatchObject([{ action: "Exported members" }]);
    expect((await get("videos", "format=csv")).status).toBe(200);
    expect((await get("nope")).status).toBe(404);
    expect((await get("constructor")).status).toBe(404);
    expect((await get("members", "format=exe")).status).toBe(404);
    expect((await get("members", "ageMin=abc")).status).toBe(400);
    await fx.signInAs(await fx.member());
    expect((await get("members")).status).toBe(403);
  });
});

describe("ADM-2 the activity log", () => {
  it("records who did what", async () => {
    const person = await fx.member();
    const clip = await fx.video({ title: "A clip" });
    await people.setMemberPlan(person.id, "MEMBER");
    await people.setMemberSuspended(person.id, true);
    await admin.setVideoAccess({ videoId: clip.id, access: "MEMBERS" });
    await videos.deleteVideo(clip.id);
    const log = await prisma.auditLog.findMany({ orderBy: { createdAt: "asc" } });
    expect(log.map((row) => row.action)).toEqual([
      "Set a member’s plan", "Suspended a member", "Changed access level", "Deleted a video",
    ]);
    expect(log[0].actorEmail).toMatch(/^staff/);
  });
});

describe("ADM-3 ordering", () => {
  it("reorders videos in a level, lessons, chapters and levels", async () => {
    const [a, b] = [await fx.video(), await fx.video()];
    await admin.saveLevel({ name: "Roots", description: "Where to begin.", videoIds: [b.id, a.id] });
    const roots = await prisma.level.findFirstOrThrow();
    const order = () => prisma.video.findMany({ where: { levelId: roots.id }, orderBy: { levelOrder: "asc" } });
    expect((await order()).map((v) => v.id)).toEqual([b.id, a.id]);
    await admin.saveLevel({ id: roots.id, name: "Roots", description: "Where to begin.", videoIds: [a.id] });
    expect((await order()).map((v) => v.id)).toEqual([a.id]);

    for (const title of ["Chapter one", "Chapter two"]) await videos.saveChapter({ videoId: a.id, title });
    const [one, two] = await prisma.chapter.findMany({ orderBy: { order: "asc" } });
    await videos.moveChapter(two.id, -1);
    expect((await prisma.chapter.findMany({ orderBy: { order: "asc" } })).map((c) => c.id)).toEqual([two.id, one.id]);

    for (const title of ["Lesson A", "Lesson B", "Lesson C"]) await videos.saveLesson({ chapterId: one.id, title, durationMinutes: 5 });
    const lessons = await prisma.lesson.findMany({ orderBy: { order: "asc" } });
    await videos.moveLesson(lessons[0].id, 1);
    await videos.moveLesson(lessons[2].id, 1); // Already last.
    await videos.deleteLesson(lessons[1].id);
    expect((await prisma.lesson.findMany({ orderBy: { order: "asc" } })).map((l) => [l.title, l.order])).toEqual([
      ["Lesson A", 0], ["Lesson C", 1],
    ]);

    await admin.saveLevel({ name: "Trunk", description: "What comes next.", videoIds: [] });
    const [first, second] = await prisma.level.findMany({ orderBy: { order: "asc" } });
    await admin.reorderLevels({ orderedIds: [second.id, first.id] });
    await admin.deleteLevel(second.id);
    expect(await prisma.level.findMany()).toMatchObject([{ id: first.id, order: 0 }]);
  });
});

describe("content", () => {
  it("guards focus areas and instructors still in use", async () => {
    await content.saveCategory({ name: "Balance" });
    expect((await content.saveCategory({ name: "Balance" })).ok).toBe(false);
    const cat = await prisma.category.findFirstOrThrow();
    const teacher = await fx.master();
    const clip = await fx.video({ categoryId: cat.id, masterId: teacher.id });
    expect((await content.deleteCategory(cat.id)).ok).toBe(false);
    expect((await content.deleteMaster(teacher.id)).ok).toBe(false);
    await videos.deleteVideo(clip.id);
    expect((await content.deleteCategory(cat.id)).ok).toBe(true);
    expect((await content.deleteMaster(teacher.id)).ok).toBe(true);
  });

  it("saves posts and team members, refusing script links", async () => {
    const post = {
      title: "A post", category: "Balance", excerpt: "A short excerpt.",
      body: "A body that is comfortably longer than fifty characters in total.",
    };
    expect((await content.saveBlogPost(post)).ok).toBe(true);
    expect((await content.saveBlogPost({ ...post, thumbnailUrl: "javascript:alert(1)" })).ok).toBe(false);
    await content.saveBlogPost(post);
    expect(new Set((await prisma.blogPost.findMany()).map((p) => p.slug)).size).toBe(2);

    const person = { name: "Ann", role: "Coach", bio: "Helps people move well." };
    await content.saveTeamMember(person);
    await content.saveTeamMember({ ...person, name: "Bob" });
    const [ann, bob] = await prisma.teamMember.findMany({ orderBy: { order: "asc" } });
    await content.reorderTeam({ orderedIds: [bob.id, ann.id] });
    await content.deleteTeamMember(bob.id);
    expect(await prisma.teamMember.findMany()).toMatchObject([{ name: "Ann", order: 0 }]);
  });

  describe("journal posts", () => {
    const post = {
      title: "Steady feet", category: "Balance", excerpt: "A short excerpt.", tags: ["chair", "chair", "feet"],
      body: "A body that is comfortably longer than fifty characters in total.",
    };
    const save = async (input: object) => {
      const result = await content.saveBlogPost(input);
      return { ...result, row: result.post && (await prisma.blogPost.findUniqueOrThrow({ where: { id: result.post.id } })) };
    };

    it("lets a draft be unfinished, and asks for the rest when publishing", async () => {
      const draft = await save({ title: "Only a title", publish: false });
      expect(draft.row).toMatchObject({ publishedAt: null, slug: "only-a-title", readMinutes: 1 });
      expect(await save({ id: draft.post!.id, title: "Only a title" })).toMatchObject({ ok: false, message: "Pick a category." });
      expect(await save({ ...post, body: `${post.body} ![x](photo.jpg)` })).toMatchObject({
        ok: false, message: "Add the missing pictures first: photo.jpg.",
      });
    });

    it("lets the address change until the post is public", async () => {
      const first = await save({ ...post, publish: false });
      const second = await save({ ...post, id: first.post!.id, slug: "New Address!", publish: false });
      expect(second.row!.slug).toBe("new-address");
      const third = await save({ ...post, id: first.post!.id, slug: "new-address" });
      expect(third.row!.publishedAt).toBeInstanceOf(Date);
      const fourth = await save({ ...post, id: first.post!.id, title: "Renamed", slug: "other" });
      expect(fourth.row).toMatchObject({ slug: "new-address", title: "Renamed", publishedAt: third.row!.publishedAt, tags: ["chair", "feet"] });
      expect((await save({ ...post, slug: "new-address" })).row!.slug).toMatch(/^new-address-/);
    });

    it("refuses to overwrite what someone else saved", async () => {
      const first = await save(post);
      const loadedAt = first.post!.updatedAt;
      const mine = await save({ ...post, id: first.post!.id, loadedAt, title: "Mine" });
      expect(mine.ok).toBe(true);
      expect(await save({ ...post, id: first.post!.id, loadedAt, title: "Theirs" })).toMatchObject({
        ok: false, message: expect.stringContaining("Someone else"),
      });
    });

    it("keeps drafts and scheduled posts out of the feed, and the author optional", async () => {
      await content.saveTeamMember({ name: "Ann", role: "Coach", bio: "Helps people move well." });
      const ann = await prisma.teamMember.findFirstOrThrow();
      const live = await save({ ...post, title: "Live & well", authorId: ann.id });
      await save({ ...post, title: "Hidden draft", publish: false });
      expect(await save({ ...post, title: "Next year", publishOn: "2999-01-01" })).toMatchObject({ message: "Scheduled “Next year”." });
      const response = await feed();
      const xml = await response.text();
      expect(response.headers.get("content-type")).toContain("application/rss+xml");
      expect(xml).toContain("<title>Live &amp; well</title>");
      expect(xml).not.toMatch(/Hidden draft|Next year/);

      expect(live.row!.authorId).toBe(ann.id);
      await content.deleteTeamMember(ann.id);
      expect(await prisma.blogPost.findUnique({ where: { id: live.post!.id } })).toMatchObject({ authorId: null });
      expect((await save({ ...post, id: live.post!.id, authorId: ann.id })).row!.authorId).toBeNull();
    });
  });

  it("adds a linked video as a draft or published, with a unique address", async () => {
    const base = {
      title: "Same title", categoryId: (await fx.category()).id, access: "FREE", intensity: "GENTLE",
      stance: "SEATED", durationMinutes: 5, sourceUrl: "https://cdn.example/a.mp4",
    };
    await admin.createVideo({ ...base, publishImmediately: false });
    await admin.createVideo({ ...base, earlyAccessUntil: "2030-01-31" });
    const rows = await prisma.video.findMany({ orderBy: { createdAt: "asc" } });
    expect(rows.map((r) => r.status)).toEqual(["DRAFT", "PUBLISHED"]);
    expect(rows[0].slug).not.toBe(rows[1].slug);
    expect(rows[1].earlyAccessUntil?.toISOString()).toBe("2030-01-31T23:59:59.000Z");
    expect((await admin.createVideo({ ...base, sourceUrl: "javascript:alert(1)" })).ok).toBe(false);
  });

  it("replaces a transcript, or refuses it whole", async () => {
    const clip = await fx.video();
    await videos.saveTranscript({ videoId: clip.id, text: "0:05  Breathe in.\n1:10  Breathe out." });
    expect((await videos.saveTranscript({ videoId: clip.id, text: "no time" })).ok).toBe(false);
    expect(await prisma.transcriptLine.findMany({ orderBy: { startSeconds: "asc" } })).toMatchObject([
      { startSeconds: 5 }, { startSeconds: 70 },
    ]);
  });
});

describe("members and reports", () => {
  it("finds members by name or email whatever the case, and by plan, class and age", async () => {
    await fx.member({ name: "Margaret", age: 72, plan: "PREMIUM", track: "SEATED" });
    await fx.member({ name: "Harold", age: 65, email: "HW@example.com" });
    const names = async (filter: Parameters<typeof getRoster>[0]) => (await getRoster(filter)).map((r) => r.name).sort();
    expect(await names({})).toEqual(["Harold", "Margaret"]);
    expect(await names({ name: "MARG" })).toEqual(["Margaret"]);
    expect(await names({ name: "hw@" })).toEqual(["Harold"]);
    expect(await names({ plan: "PREMIUM", track: "SEATED", ageMin: 70 })).toEqual(["Margaret"]);
    expect(await names({ ageMax: 60 })).toEqual([]);
  });

  it("summarises membership and shows one member in full", async () => {
    const person = await fx.member();
    expect((await getReportSummary()).totalMembers).toBe(1);
    expect(await getMemberDetail(person.id)).toMatchObject({ email: person.email });
    expect(await getMemberDetail("nope")).toBeNull();
  });
});

describe("CAT-1 video length", () => {
  const edit = async (id: string, change: object = {}) => {
    const video = (await getVideoForEdit(id))!;
    return videos.updateVideo({
      ...video, summary: "", masterId: "", levelId: "", sourceUrl: "", thumbnailUrl: "", ...change,
    });
  };
  const lengthOf = async (id: string) => (await prisma.video.findUniqueOrThrow({ where: { id } })).duration;

  it("keeps the measured length unless staff type another one", async () => {
    await fx.signInAs(await fx.staff());
    const video = await fx.video({ duration: 749 });
    expect(await edit(video.id, { title: "New title" })).toMatchObject({ ok: true });
    expect(await lengthOf(video.id)).toBe(749);
    expect(await edit(video.id, { durationMinutes: 15 })).toMatchObject({ ok: true });
    expect(await lengthOf(video.id)).toBe(900);
  });

  it("lets a clip of a few seconds be edited", async () => {
    await fx.signInAs(await fx.staff());
    const video = await fx.video({ duration: 3 });
    expect(await edit(video.id)).toMatchObject({ ok: true });
    expect(await lengthOf(video.id)).toBe(3);
  });
});

// Last: a spy on a Prisma client method cannot be fully undone.
describe("operations", () => {
  const run = (headers: HeadersInit) => cron(fx.http("/api/cron/recompute-status", { method: "POST", headers }));

  it("lets the scheduler in with either header, and nobody else", async () => {
    expect((await run({})).status).toBe(401);
    expect((await run({ "x-cron-secret": "wrong" })).status).toBe(401);
    expect((await run({ authorization: "Bearer test-cron-secret" })).status).toBe(200);
    const body = await (await run({ "x-cron-secret": "test-cron-secret" })).json();
    expect(body).toMatchObject({ members: 0, statuses: { ACTIVE: 0 }, billing: 0 });
  });

  it("prunes what has expired and keeps the rest", async () => {
    const past = new Date(Date.now() - 40 * 86_400_000);
    await prisma.magicLinkToken.create({ data: { tokenHash: "old", email: "a@example.com", expires: past } });
    await prisma.magicLinkToken.create({ data: { tokenHash: "new", email: "a@example.com", expires: new Date(Date.now() + 9e5) } });
    await prisma.outboxEvent.create({ data: { type: "X", payload: {}, status: "DONE", processedAt: past } });
    await prisma.outboxEvent.create({ data: { type: "X", payload: {}, status: "DEAD", processedAt: past } });
    expect(await pruneExpired()).toMatchObject({ magicLinkTokens: 1, events: 1, sessions: 0 });
  });

  it("reports health without details", async () => {
    expect(await (await health()).json()).toEqual({ ok: true });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const query = vi.spyOn(prisma, "$queryRaw").mockRejectedValue(new Error("password=hunter2"));
    const response = await health();
    query.mockRestore();
    expect([response.status, await response.text()]).toEqual([503, '{"ok":false}']);
  });
});

describe("the console overview", () => {
  const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);

  it("counts the same members as the lists it links to", async () => {
    await fx.member({ name: "Regular", plan: "PREMIUM" });
    await fx.member({ name: "Gone", lastActiveAt: daysAgo(400), createdAt: daysAgo(500) });
    const { members } = await getAdminOverview();
    expect(members).toMatchObject({ total: 2, joined30: 1, active7: 1, byPlan: { BASIC: 1, MEMBER: 0, PREMIUM: 1 } });
    for (const status of ["ACTIVE", "AT_RISK", "INACTIVE"] as const) {
      expect((await getRoster({ status })).length, status).toBe(members.byStatus[status]);
    }
    expect((await getRoster({ status: "INACTIVE" })).map((row) => row.name)).toEqual(["Gone"]);
  });

  it("adds up practice by members, not staff", async () => {
    const video = await fx.video();
    const day = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);
    for (const person of [await fx.member(), await fx.member(), await fx.staff()]) {
      await prisma.practiceDay.create({ data: { userId: person.id, videoId: video.id, day, seconds: 600 } });
    }
    const { weekly, topVideos } = await getAdminOverview();
    expect(weekly.at(-1)!.minutes).toBe(20);
    expect(topVideos).toEqual([{ id: video.id, title: video.title, minutes: 20 }]);
  });
});

describe("quick search", () => {
  const find = async (user: { id: string }, inConsole: boolean) => {
    await fx.signInAs(user);
    const groups = await quickSearch((await getViewer())!, "willow", inConsole);
    return Object.fromEntries(groups.map((group) => [group.label, group.hits.map((hit) => hit.label)]));
  };

  it("shows people and drafts to staff in the console, and to nobody else", async () => {
    const person = await fx.member({ name: "Willow Reed" });
    await fx.video({ title: "Willow in the wind", status: "PUBLISHED" });
    await fx.video({ title: "Willow draft", status: "DRAFT" });
    const publicOnly = { Videos: ["Willow in the wind"] };
    expect(await find(person, true)).toEqual(publicOnly);
    const staff = await fx.staff();
    expect(await find(staff, false)).toEqual(publicOnly);
    expect(await find(staff, true)).toEqual({
      Members: ["Willow Reed"],
      Videos: ["Willow draft", "Willow in the wind"],
    });
  });
});

describe("the calendar", () => {
  const once = {
    kind: "CLASS", title: "Willow class", startsOn: "2026-12-07", endsOn: "2026-12-07", startMinute: 540, endMinute: 600, everyWeeks: 0,
  };
  const weekly = { ...once, everyWeeks: 1, weekdays: [0, 2], repeatUntil: "2026-12-31" };

  it("saves, changes and deletes, and logs each", async () => {
    const master = await fx.master("Ken Ryu");
    expect(await calendar.saveScheduleEvent({ ...once, masterId: master.id })).toMatchObject({ ok: true });
    const [saved] = await getSchedule();
    expect(saved).toMatchObject({ title: "Willow class", startsOn: "2026-12-07", startMinute: 540, masterName: "Ken Ryu", weekdays: [] });

    await calendar.saveScheduleEvent({ ...saved, startsOn: "2026-12-08", endsOn: "2026-12-08" });
    expect((await getSchedule()).map(({ startsOn }) => startsOn)).toEqual(["2026-12-08"]);
    // An instructor leaving does not take the class with them.
    await prisma.master.delete({ where: { id: master.id } });
    expect((await getSchedule())[0].masterName).toBeNull();

    expect(await calendar.deleteScheduleEvent(saved.id)).toMatchObject({ ok: true });
    expect(await getSchedule()).toEqual([]);
    expect((await calendar.saveScheduleEvent({ ...saved, masterId: null })).ok).toBe(false);
    expect((await prisma.auditLog.findMany()).map(({ action }) => action).sort()).toEqual([
      "Added to the calendar", "Changed the calendar", "Removed from the calendar",
    ]);
  });

  it("calls off one day of a repeating class only", async () => {
    await calendar.saveScheduleEvent(weekly);
    const [{ id }] = await getSchedule();
    await calendar.skipScheduleDay(id, "2026-12-09");
    await calendar.skipScheduleDay(id, "2026-12-09");
    expect((await getSchedule())[0].skipped).toEqual(["2026-12-09"]);
    expect((await getComingUp("2026-12-07")).map(({ day }) => day)).toEqual(["2026-12-07", "2026-12-14", "2026-12-16", "2026-12-21"]);
    expect((await calendar.skipScheduleDay(id, "soon")).ok).toBe(false);
  });

  it.each([
    ["ends before it starts", { ...once, endMinute: 500 }, /after the start/],
    ["has no end time", { ...once, endMinute: null }, /both/],
    ["lasts less than a day", { ...once, startMinute: null, endMinute: null, endsOn: "2026-12-01" }, /last day/],
    ["repeats on no day", { ...weekly, weekdays: [] }, /at least one day/],
    ["stops before it starts", { ...weekly, repeatUntil: "2026-01-01" }, /stop repeating/],
    ["falls on no real day", { ...once, startsOn: "2026-02-30" }, /Choose a day/],
    ["names an unknown instructor", { ...once, masterId: "nope" }, /instructor/],
  ])("refuses something that %s", async (_, input, reason) => {
    const result = await calendar.saveScheduleEvent(input);
    expect(result.ok).toBe(false);
    expect(result.message).toMatch(reason);
    expect(await getSchedule()).toEqual([]);
  });

  it("is searched by staff in the console only", async () => {
    await calendar.saveScheduleEvent(once);
    const viewer = (await getViewer())!;
    expect((await quickSearch(viewer, "willow", true)).map(({ label }) => label)).toEqual(["Calendar"]);
    expect(await quickSearch(viewer, "willow", false)).toEqual([]);
  });
});
