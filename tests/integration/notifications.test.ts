import { beforeEach, describe, expect, it, vi } from "vitest";

const mail = vi.hoisted(() => ({ sent: [] as { to: string; text: string }[], failFor: new Set<string>() }));
vi.mock("@/lib/mail", async (original) => ({
  ...(await original<typeof import("@/lib/mail")>()),
  sendEmail: async (message: { to: string; text: string }) => {
    if (mail.failFor.has(message.to)) throw new Error("mailbox unavailable");
    mail.sent.push(message);
    return { delivered: true };
  },
}));

import { setVideoAccess, setVideoStatus } from "@/actions/admin";
import { updateVideo } from "@/actions/admin-video";
import { findPeopleForClass, setClassMember } from "@/actions/admin-calendar";
import { announcementReach, retryDelivery, sendAnnouncement } from "@/actions/admin-people";
import { GET as list, PATCH as markRead } from "@/app/api/notifications/route";
import { GET as stream } from "@/app/api/notifications/stream/route";
import { prisma } from "@/lib/db";
import { dispatchNow, drainOutbox, publish } from "@/lib/events/outbox";
import { unsubscribeUrl, verifyUnsubscribe } from "@/lib/notifications/unsubscribe";
import { onMemberUpdate } from "@/lib/realtime";
import * as fx from "../setup/fixtures";

const notesOf = (userId: string) => prisma.notification.findMany({ where: { userId } });
const makeDue = () => prisma.outboxEvent.updateMany({ data: { availableAt: new Date(0) } });

beforeEach(async () => {
  await fx.reset();
  mail.sent.length = 0;
  mail.failFor.clear();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

async function world() {
  const [boss, cat, teacher, tier] = [await fx.staff(), await fx.category("Balance"), await fx.master("Ken Ryu"), await fx.level("Roots")];
  const draft = await fx.video({
    status: "DRAFT", categoryId: cat.id, masterId: teacher.id, levelId: tier.id, access: "PREMIUM",
  });
  await fx.signInAs(boss);
  return { boss, cat, teacher, tier, draft };
}
const follow = (userId: string, kind: string, target: object) =>
  prisma.follow.create({ data: { userId, kind, ...target } });

describe("NOT-1 publishing", () => {
  it("tells every kind of follower once, for the most specific reason", async () => {
    const { cat, teacher, tier, draft } = await world();
    const [byAll, byLevel, byCategory, nobody, suspended] = [
      await fx.member(), await fx.member(), await fx.member(), await fx.member(),
      await fx.member({ suspendedAt: new Date() }),
    ];
    await follow(byAll.id, "CATEGORY", { categoryId: cat.id });
    await follow(byAll.id, "MASTER", { masterId: teacher.id });
    await follow(byAll.id, "LEVEL", { levelId: tier.id });
    await follow(byLevel.id, "LEVEL", { levelId: tier.id });
    await follow(byCategory.id, "CATEGORY", { categoryId: cat.id });
    await follow(suspended.id, "CATEGORY", { categoryId: cat.id });

    const result = await setVideoStatus({ videoId: draft.id, status: "PUBLISHED" });
    expect(result.message).toBe("Published — 3 member(s) notified.");
    const reasons = [await notesOf(byAll.id), await notesOf(byLevel.id), await notesOf(byCategory.id)];
    expect(reasons.map((notes) => notes.length)).toEqual([1, 1, 1]);
    expect(reasons[0][0].reason).toContain("Ken Ryu");
    expect(reasons[1][0].reason).toContain("Roots");
    expect(reasons[2][0].reason).toContain("Balance");
    expect(await notesOf(nobody.id)).toHaveLength(0);
    expect(await notesOf(suspended.id)).toHaveLength(0);
  });

  it("does not announce a video again when it is hidden and republished", async () => {
    const { cat, draft } = await world();
    const person = await fx.member();
    await follow(person.id, "CATEGORY", { categoryId: cat.id });
    for (const status of ["PUBLISHED", "DRAFT", "PUBLISHED"]) await setVideoStatus({ videoId: draft.id, status });
    expect(await notesOf(person.id)).toHaveLength(1);
  });

  it("publishes one event when two people press Publish together", async () => {
    const { draft } = await world();
    await Promise.all([1, 2, 3].map(() => setVideoStatus({ videoId: draft.id, status: "PUBLISHED" })));
    expect(await prisma.outboxEvent.count({ where: { type: "VIDEO_PUBLISHED" } })).toBe(1);
  });

  it("reaches a large following", async () => {
    const { cat, draft } = await world();
    await prisma.user.createMany({
      data: Array.from({ length: 1200 }, (_, i) => ({ id: `u${String(i).padStart(5, "0")}`, email: `u${i}@example.com` })),
    });
    await prisma.follow.createMany({
      data: Array.from({ length: 1200 }, (_, i) => ({
        userId: `u${String(i).padStart(5, "0")}`, kind: "CATEGORY", categoryId: cat.id,
      })),
    });
    const { message } = await setVideoStatus({ videoId: draft.id, status: "PUBLISHED" });
    expect(message).toContain("1200 member(s)");
  });
});

describe("NOT-2 changes to a published video", () => {
  it("announces opening to a lower tier, but not closing to a higher one", async () => {
    const { cat, draft } = await world();
    const person = await fx.member();
    await follow(person.id, "CATEGORY", { categoryId: cat.id });
    await setVideoStatus({ videoId: draft.id, status: "PUBLISHED" });

    await setVideoAccess({ videoId: draft.id, access: "MEMBERS" });
    expect(await notesOf(person.id)).toHaveLength(2);
    await setVideoAccess({ videoId: draft.id, access: "PREMIUM" });
    expect(await notesOf(person.id)).toHaveLength(2);
  });

  it("sends a note with an edit only when staff write one", async () => {
    const { cat, draft } = await world();
    const person = await fx.member();
    await follow(person.id, "CATEGORY", { categoryId: cat.id });
    await setVideoStatus({ videoId: draft.id, status: "PUBLISHED" });
    const edit = (extra: object) =>
      updateVideo({
        id: draft.id, title: "New title", categoryId: cat.id, access: "PREMIUM", status: "PUBLISHED",
        intensity: "GENTLE", stance: "SEATED", durationMinutes: 10, ...extra,
      });
    await edit({});
    expect(await notesOf(person.id)).toHaveLength(1);
    await edit({ changeNote: "Now with captions" });
    expect((await notesOf(person.id)).map((n) => n.reason)).toContain("Now with captions");
  });
});

describe("NOT-3 announcements", () => {
  it("go to everyone, one plan, or one focus area", async () => {
    const { cat } = await world();
    const [basic, premium] = [await fx.member(), await fx.member({ plan: "PREMIUM" })];
    await follow(basic.id, "CATEGORY", { categoryId: cat.id });
    const send = (audience: string, audienceValue?: string) =>
      sendAnnouncement({ title: "Class news", body: "A new class on Monday.", audience, audienceValue });

    expect((await send("ALL")).message).toBe("Sent. 2 in notifications, 0 by email.");
    expect((await send("PLAN", "PREMIUM")).message).toBe("Sent. 1 in notifications, 0 by email.");
    expect((await send("CATEGORY", cat.id)).message).toBe("Sent. 1 in notifications, 0 by email.");
    expect(await notesOf(basic.id)).toHaveLength(2);
    expect(await notesOf(premium.id)).toHaveLength(2);
    expect((await send("PLAN", "GOLD")).ok).toBe(false);
    expect((await send("CATEGORY")).ok).toBe(false);
    expect((await send("CATEGORY", "nope")).ok).toBe(false);
  });
});

describe("NOT-7 announcements to a class", () => {
  const say = (audienceValue?: string) =>
    ({ title: "Class news", body: "We start at 11 on Monday.", audience: "CLASS", audienceValue });

  it("reach only its people, each in the way they chose", async () => {
    for (const name of ["SMTP_HOST", "SMTP_USER", "SMTP_PASS"]) vi.stubEnv(name, "set");
    await world();
    const [bell, both, mailOnly, off, suspended, other] = [
      await fx.member(), await fx.member({ notifyEmail: true }),
      await fx.member({ notifyInApp: false, notifyEmail: true }), await fx.member({ notifyInApp: false }),
      await fx.member({ suspendedAt: new Date(), notifyEmail: true }), await fx.member({ notifyEmail: true }),
    ];
    const day = new Date("2031-03-03");
    const [qigong, balance] = await Promise.all(
      ["Qigong", "Balance"].map((title) => prisma.scheduleEvent.create({ data: { title, startsOn: day, endsOn: day, startMinute: 600, endMinute: 660 } })),
    );
    for (const person of [bell, both, mailOnly, off, suspended]) await setClassMember(qigong.id, person.id, true);
    await setClassMember(balance.id, other.id, true);

    expect(await announcementReach(say(qigong.id))).toMatchObject({ people: 4, inApp: 2, email: 2, neither: 1 });
    expect((await sendAnnouncement(say(qigong.id))).message).toBe("Sent. 2 in notifications, 2 by email.");
    await drainOutbox();
    expect(mail.sent.map((m) => m.to).sort()).toEqual([both.email, mailOnly.email].sort());
    expect(await prisma.notification.count()).toBe(2);
    expect(await notesOf(other.id)).toHaveLength(0);
    expect(await prisma.announcement.findFirstOrThrow()).toMatchObject({
      audienceLabel: "People in Qigong (Mar 3, 10 am)", inAppCount: 2, emailCount: 2,
    });
    vi.unstubAllEnvs();
  });

  it("are refused for an empty, missing or unnamed class", async () => {
    await world();
    await fx.member();
    const day = new Date("2031-03-03");
    const empty = await prisma.scheduleEvent.create({ data: { title: "Empty", startsOn: day, endsOn: day } });
    for (const value of [empty.id, "nope", "", undefined]) expect((await sendAnnouncement(say(value))).ok).toBe(false);
    expect(await announcementReach(say())).toBeNull();
    expect(await prisma.announcement.count()).toBe(0);
  });

  it("use a list only staff can see or change", async () => {
    const { boss } = await world();
    const person = await fx.member({ name: "Rosa Diaz" });
    const day = new Date("2031-03-03");
    const event = await prisma.scheduleEvent.create({ data: { title: "Qigong", startsOn: day, endsOn: day } });
    expect(await findPeopleForClass(event.id, "rosa")).toEqual([{ id: person.id, name: "Rosa Diaz", email: person.email }]);
    await setClassMember(event.id, person.id, true);
    await setClassMember(event.id, person.id, true);
    expect(await prisma.classMember.count()).toBe(1);
    expect(await prisma.auditLog.count({ where: { action: "Added to a class" } })).toBe(1);
    expect(await findPeopleForClass(event.id, "rosa")).toEqual([]);
    expect((await setClassMember(event.id, boss.id, true)).ok).toBe(false);

    await fx.signInAs(person);
    await expect(findPeopleForClass(event.id, "rosa")).rejects.toThrow();
    await expect(setClassMember(event.id, person.id, false)).rejects.toThrow();
    await expect(announcementReach(say(event.id))).rejects.toThrow();
    await prisma.scheduleEvent.delete({ where: { id: event.id } });
    expect(await prisma.classMember.count()).toBe(0);
  });
});

describe("NOT-4 live updates", () => {
  it("reach the right member through PostgreSQL", async () => {
    const { cat, draft } = await world();
    const [person, other] = [await fx.member(), await fx.member()];
    await follow(person.id, "CATEGORY", { categoryId: cat.id });
    const [mine, theirs] = [vi.fn(), vi.fn()];
    const stops = [onMemberUpdate(person.id, mine), onMemberUpdate(other.id, theirs)];
    await vi.waitFor(async () => {
      const [{ count }] = await prisma.$queryRaw<{ count: bigint }[]>`
        SELECT count(*) FROM pg_stat_activity WHERE query LIKE 'LISTEN%' AND datname = current_database()`;
      expect(Number(count)).toBe(1);
    }, 5_000);

    await setVideoStatus({ videoId: draft.id, status: "PUBLISHED" });
    await vi.waitFor(() => expect(mine).toHaveBeenCalledTimes(1), 5_000);
    expect(theirs).not.toHaveBeenCalled();
    stops.forEach((stop) => stop());
  });

  it("are for signed-in members only", async () => {
    expect((await stream(fx.http("/api/notifications/stream"))).status).toBe(401);
  });
});

describe("NOT-5 email", () => {
  it("goes only to members who opted in, with a working unsubscribe link", async () => {
    const { cat, draft } = await world();
    const [yes, no] = [await fx.member({ notifyEmail: true, notifyInApp: false }), await fx.member()];
    for (const person of [yes, no]) await follow(person.id, "CATEGORY", { categoryId: cat.id });
    await setVideoStatus({ videoId: draft.id, status: "PUBLISHED" });
    await drainOutbox();

    expect(mail.sent.map((m) => m.to)).toEqual([yes.email]);
    expect(await notesOf(yes.id)).toHaveLength(0);
    const url = new URL(unsubscribeUrl(yes.id));
    expect(mail.sent[0].text).toContain(url.toString());
    expect(verifyUnsubscribe(yes.id, url.searchParams.get("t")!)).toBe(true);
    expect(verifyUnsubscribe(no.id, url.searchParams.get("t")!)).toBe(false);
  });
});

describe("NOT-6 reading", () => {
  it("lists, pages and marks one or all as read, for their owner only", async () => {
    const [person, other] = [await fx.member(), await fx.member()];
    const clip = await fx.video();
    await prisma.notification.createMany({
      data: Array.from({ length: 35 }, () => ({ userId: person.id, videoId: clip.id, reason: "New" })),
    });
    await fx.signInAs(person);
    const first = await (await list()).json();
    expect(first).toMatchObject({ unread: 35, total: 35 });

    const patch = (body?: object) =>
      markRead(fx.http("/api/notifications", { method: "PATCH", body: body && JSON.stringify(body) }));
    expect(await (await patch({ id: first.items[0].id })).json()).toMatchObject({ unread: 34 });

    await fx.signInAs(other);
    await patch({ id: first.items[1].id });
    await fx.signInAs(person);
    expect(await (await list()).json()).toMatchObject({ unread: 34 });
    expect(await (await patch()).json()).toMatchObject({ unread: 0 });
  });

  it("hides notices about a video that was taken back to draft", async () => {
    const person = await fx.member();
    const clip = await fx.video({ status: "DRAFT" });
    await prisma.notification.create({ data: { userId: person.id, videoId: clip.id, reason: "New" } });
    await fx.signInAs(person);
    expect(await (await list()).json()).toMatchObject({ unread: 0, items: [] });
  });
});

describe("NOT-7 reliability", () => {
  const email = (to: string) =>
    prisma.$transaction((tx) => publish(tx, { type: "EMAIL_REQUESTED", to, subject: "s", text: "t" }));

  it("stores the event with the change, or not at all", async () => {
    await expect(
      prisma.$transaction(async (tx) => {
        await publish(tx, { type: "VIDEO_UPLOADED", videoId: "x" });
        throw new Error("rolled back");
      }),
    ).rejects.toThrow("rolled back");
    expect(await prisma.outboxEvent.count()).toBe(0);
  });

  it("delivers an event that the publishing process never got to", async () => {
    await email("a@example.com");
    expect(await drainOutbox()).toBe(1);
    expect(mail.sent).toHaveLength(1);
    expect(await prisma.outboxEvent.findFirst()).toMatchObject({ status: "DONE" });
  });

  it("delivers each event once when several workers poll together", async () => {
    for (let i = 0; i < 40; i += 1) await email(`p${i}@example.com`);
    await Promise.all(Array.from({ length: 5 }, () => drainOutbox({ limit: 10 })));
    while ((await drainOutbox()) > 0);
    expect(new Set(mail.sent.map((m) => m.to)).size).toBe(40);
    expect(mail.sent).toHaveLength(40);
  });

  it("retries later, gives up after six tries, and can be restarted by staff", async () => {
    mail.failFor.add("bad@example.com");
    const id = await email("bad@example.com");
    await dispatchNow(id);
    const failed = await prisma.outboxEvent.findUniqueOrThrow({ where: { id } });
    expect(failed).toMatchObject({ status: "PENDING", attempts: 1, lastError: expect.stringContaining("mailbox") });
    expect(failed.availableAt.getTime()).toBeGreaterThan(Date.now());
    expect(await drainOutbox()).toBe(0);

    for (let i = 0; i < 5; i += 1) {
      await makeDue();
      await drainOutbox();
    }
    expect(await prisma.outboxEvent.findUnique({ where: { id } })).toMatchObject({ status: "DEAD", attempts: 6 });

    mail.failFor.clear();
    await fx.signInAs(await fx.staff());
    expect((await retryDelivery(id)).ok).toBe(true);
    expect(mail.sent).toHaveLength(1);
    expect((await retryDelivery(id)).ok).toBe(false);
  });

  it("does not repeat the subscribers that worked when another one fails", async () => {
    const { cat, draft } = await world();
    const person = await fx.member({ notifyEmail: true });
    await follow(person.id, "CATEGORY", { categoryId: cat.id });
    await prisma.$executeRaw`ALTER TABLE "OutboxEvent" ADD CONSTRAINT broken CHECK ("type" <> 'EMAIL_REQUESTED')`;
    await setVideoStatus({ videoId: draft.id, status: "PUBLISHED" });
    expect(await prisma.eventDelivery.findMany()).toMatchObject([{ subscriber: "in-app", result: 1 }]);

    await prisma.$executeRaw`ALTER TABLE "OutboxEvent" DROP CONSTRAINT broken`;
    await makeDue();
    await drainOutbox();
    await drainOutbox();
    expect(await notesOf(person.id)).toHaveLength(1);
    expect(mail.sent).toHaveLength(1);
  });
});
