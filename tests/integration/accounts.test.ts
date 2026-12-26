import { beforeEach, describe, expect, it, vi } from "vitest";

import * as auth from "@/actions/auth";
import * as people from "@/actions/admin-people";
import * as member from "@/actions/member";
import { createAccountFromCheckIn, submitHealthCheckIn } from "@/actions/onboarding";
import { GET as exportAccount } from "@/app/api/account/export/route";
import { GET as callback } from "@/app/api/auth/callback/route";
import { consumeMagicLink, getViewer, issueMagicLink, issueStaffToken } from "@/lib/auth";
import { prisma } from "@/lib/db";
import * as fx from "../setup/fixtures";

const ANSWERS = { mobility: "seated", surgery: "no", dizzy: "rarely", joints: "none" } as const;
const tokenIn = (url: string | undefined) => new URL(url!).searchParams.get("token")!;
const PASSWORD = "a-long-enough-password";

beforeEach(async () => {
  await fx.reset();
  vi.spyOn(console, "info").mockImplementation(() => undefined);
});

describe("AUT-1 check-in answers wait for the address to be verified", () => {
  async function checkInAs(email: string) {
    await submitHealthCheckIn(ANSWERS);
    return createAccountFromCheckIn(null, fx.form({ email, name: "Someone", age: "80" }));
  }

  it("changes nothing on an existing account until its link is opened", async () => {
    const owner = await fx.member({ email: "owner@example.com", name: "Owner", track: "ACTIVE" });
    const { devUrl } = await checkInAs("owner@example.com");
    expect(await prisma.user.findUnique({ where: { id: owner.id } })).toMatchObject({
      name: "Owner",
      track: "ACTIVE",
    });

    await consumeMagicLink(tokenIn(devUrl));
    expect(await prisma.user.findUnique({ where: { id: owner.id } })).toMatchObject({
      name: "Someone",
      age: 80,
      track: "SEATED",
    });
  });

  it("creates the account, saves the answers and signs in through the link", async () => {
    const result = await checkInAs("New@Example.com ");
    expect(await prisma.user.count()).toBe(0);

    const response = await callback(fx.http(result.devUrl!));
    expect(response.headers.get("location")).toBe("http://localhost:3000/dashboard");
    expect(await getViewer()).toMatchObject({ email: "new@example.com", plan: "BASIC", track: "SEATED" });
    expect(await prisma.healthCheckIn.count()).toBe(1);
  });

  it("asks for the check-in again when its answers are gone", async () => {
    const result = await createAccountFromCheckIn(null, fx.form({ email: "a@example.com" }));
    expect(result).toMatchObject({ ok: false, message: expect.stringContaining("expired") });
  });

  it("reports each invalid field", async () => {
    await submitHealthCheckIn(ANSWERS);
    const result = await createAccountFromCheckIn(null, fx.form({ email: "nope", age: "7" }));
    expect(Object.keys(result.fieldErrors ?? {}).sort()).toEqual(["age", "email"]);
  });
});

describe("AUT-2 sign-in links", () => {
  it("lets only one of several simultaneous clicks in", async () => {
    const { devUrl } = await issueMagicLink("a@example.com");
    const results = await Promise.all(
      Array.from({ length: 5 }, () => consumeMagicLink(tokenIn(devUrl))),
    );
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await prisma.session.count()).toBe(1);
  });

  it("refuses an expired, unknown or missing link", async () => {
    const { devUrl } = await issueMagicLink("a@example.com");
    await prisma.magicLinkToken.updateMany({ data: { expires: new Date(Date.now() - 1) } });
    for (const [url, error] of [
      [devUrl!, "expired"],
      ["/api/auth/callback?token=nonsense", "expired"],
      ["/api/auth/callback", "missing-token"],
    ]) {
      const response = await callback(fx.http(url));
      expect(response.headers.get("location")).toBe(`http://localhost:3000/login?error=${error}`);
    }
  });

  it("returns to the page asked for, but never to another site", async () => {
    for (const [next, landed] of [
      ["/library/some-video", "/library/some-video"],
      ["//evil.example", "/onboarding"],
      ["https://evil.example", "/onboarding"],
    ]) {
      const { devUrl } = await auth.requestMagicLink(null, fx.form({ email: "a@example.com", next }));
      const response = await callback(fx.http(devUrl!));
      expect(response.headers.get("location")).toBe(`http://localhost:3000${landed}`);
    }
  });

  it("stores neither the link nor the session token in readable form", async () => {
    const { devUrl } = await issueMagicLink("a@example.com");
    const token = tokenIn(devUrl);
    await consumeMagicLink(token);
    const [link, session] = [
      await prisma.magicLinkToken.findFirstOrThrow(),
      await prisma.session.findFirstOrThrow(),
    ];
    expect(link.tokenHash).not.toContain(token);
    expect([...fx.request.cookies.values()]).not.toContain(session.sessionToken);
  });

  it("ends the session on sign-out and when it expires", async () => {
    const user = await fx.member();
    await fx.signInAs(user);
    expect(await fx.redirectOf(auth.signOut())).toBe("/");
    expect(await prisma.session.count()).toBe(0);

    await fx.signInAs(user);
    await prisma.session.updateMany({ data: { expires: new Date(Date.now() - 1) } });
    expect(await getViewer()).toBeNull();
  });
});

describe("AUT-3 rate limits", () => {
  it("stops emailing one address after six requests", async () => {
    const ask = () => auth.requestMagicLink(null, fx.form({ email: "a@example.com" }));
    for (let i = 0; i < 6; i += 1) expect((await ask()).ok).toBe(true);
    expect(await ask()).toMatchObject({ ok: false, message: expect.stringContaining("Too many") });
    expect((await auth.requestMagicLink(null, fx.form({ email: "b@example.com" }))).ok).toBe(true);
  });

  it("slows password guessing, even with the right password after ten failures", async () => {
    const { devUrl } = await issueStaffToken("INVITE", "boss@example.com", "Boss");
    await fx.redirectOf(
      auth.setStaffPassword(null, fx.form({ token: tokenIn(devUrl), password: PASSWORD, confirm: PASSWORD })),
    );
    const attempt = (password: string) =>
      auth.adminSignIn(null, fx.form({ email: "boss@example.com", password }));
    for (let i = 0; i < 10; i += 1) expect((await attempt("wrong-password")).ok).toBe(false);
    expect(await attempt(PASSWORD)).toMatchObject({ message: expect.stringContaining("Too many") });
  });

  it("opens again when the window has passed", async () => {
    const { withinLimit } = await import("@/lib/rate-limit");
    expect(await withinLimit("k", 1, 60)).toBe(true);
    expect(await withinLimit("k", 1, 60)).toBe(false);
    await prisma.rateLimit.updateMany({ data: { windowStart: new Date(Date.now() - 61_000) } });
    expect(await withinLimit("k", 1, 60)).toBe(true);
  });
});

describe("AUT-4 staff accounts", () => {
  it("invites, sets a password, signs in and lands on the page asked for", async () => {
    await fx.signInAs(await fx.staff());
    const invite = await people.inviteStaff({ email: "New@Work.example", name: "New Person" });
    expect(invite.ok).toBe(true);

    const set = fx.form({ token: tokenIn(invite.devUrl), password: PASSWORD, confirm: PASSWORD });
    expect(await fx.redirectOf(auth.setStaffPassword(null, set))).toBe("/admin/reports");
    expect(await auth.setStaffPassword(null, set)).toMatchObject({ ok: false });

    const signIn = (next: string) =>
      auth.adminSignIn(null, fx.form({ email: "new@work.example", password: PASSWORD, next }));
    expect(await fx.redirectOf(signIn("/admin/videos"))).toBe("/admin/videos");
    expect(await fx.redirectOf(signIn("//evil.example"))).toBe("/admin/reports");
  });

  it("refuses a short or mistyped password", async () => {
    const { devUrl } = await issueStaffToken("INVITE", "a@example.com");
    const set = (password: string, confirm: string) =>
      auth.setStaffPassword(null, fx.form({ token: tokenIn(devUrl), password, confirm }));
    expect((await set("short", "short")).fieldErrors).toHaveProperty("password");
    expect((await set(PASSWORD, `${PASSWORD}x`)).fieldErrors).toHaveProperty("confirm");
  });

  it("does not turn a member's account into a staff account", async () => {
    await fx.signInAs(await fx.staff());
    const existing = await fx.member();
    expect((await people.inviteStaff({ email: existing.email, name: "Someone" })).ok).toBe(false);
  });

  it("resets a password, ends other sessions, and does not reveal who is staff", async () => {
    const boss = await fx.staff();
    await fx.signInAs(boss);
    const known = await auth.requestPasswordReset(null, fx.form({ email: boss.email }));
    const unknown = await auth.requestPasswordReset(null, fx.form({ email: "nobody@example.com" }));
    expect(unknown.message).toBe(known.message);

    const set = fx.form({ token: tokenIn(known.devUrl), password: PASSWORD, confirm: PASSWORD });
    await fx.redirectOf(auth.setStaffPassword(null, set));
    expect(await prisma.session.count()).toBe(1);
  });

  it("keeps at least one staff account, even when two remove each other", async () => {
    const [a, b] = [await fx.staff(), await fx.staff()];
    await fx.signInAs(a);
    expect((await people.removeStaff(a.id)).ok).toBe(false);

    // Whoever loses the race is refused, or finds they are no longer staff.
    await Promise.allSettled([
      fx.actingAs(a, () => people.removeStaff(b.id)),
      fx.actingAs(b, () => people.removeStaff(a.id)),
    ]);
    expect(await prisma.user.count({ where: { role: "ADMIN" } })).toBe(1);
  });

  it("cancels an open invitation", async () => {
    await fx.signInAs(await fx.staff());
    const { devUrl } = await people.inviteStaff({ email: "x@example.com", name: "Xavier" });
    const token = await prisma.staffToken.findFirstOrThrow();
    expect((await people.cancelInvite(token.id)).ok).toBe(true);
    const set = fx.form({ token: tokenIn(devUrl), password: PASSWORD, confirm: PASSWORD });
    expect((await auth.setStaffPassword(null, set)).ok).toBe(false);
  });
});

describe("AUT-5 suspension", () => {
  it("signs the member out, blocks new links, and can be undone", async () => {
    const [boss, person] = [await fx.staff(), await fx.member()];
    await fx.signInAs(person);
    const theirs = new Map(fx.request.cookies);

    await fx.signInAs(boss);
    await people.setMemberSuspended(person.id, true);
    for (const [name, value] of theirs) fx.request.cookies.set(name, value);
    expect(await getViewer()).toBeNull();
    const blocked = await issueMagicLink(person.email);
    expect(await consumeMagicLink(tokenIn(blocked.devUrl))).toBeNull();

    await fx.signInAs(boss);
    await people.setMemberSuspended(person.id, false);
    const link = await issueMagicLink(person.email);
    expect(await consumeMagicLink(tokenIn(link.devUrl))).not.toBeNull();
  });
});

describe("AUT-6 members and their own data", () => {
  it("saves profile and notification choices, and validates them", async () => {
    const person = await fx.member();
    await fx.signInAs(person);
    expect((await member.updateProfile({ name: "Grace", age: "71" })).ok).toBe(true);
    expect((await member.updateProfile({ name: "Grace", age: "12" })).ok).toBe(false);
    await member.updateNotificationSettings({ notifyInApp: false, notifyEmail: true });
    expect(await prisma.user.findUnique({ where: { id: person.id } })).toMatchObject({
      name: "Grace", age: 71, notifyInApp: false, notifyEmail: true,
    });
  });

  it("exports the member's own data, without secrets", async () => {
    const person = await fx.member({ stripeCustomerId: "cus_secret" });
    const clip = await fx.video({ title: "My practice" });
    await prisma.progress.create({ data: { userId: person.id, videoId: clip.id, percent: 40 } });
    expect((await exportAccount()).status).toBe(401);

    await fx.signInAs(person);
    const text = await (await exportAccount()).text();
    expect(JSON.parse(text)).toMatchObject({ email: person.email, progress: [{ percent: 40 }] });
    expect(text).not.toMatch(/cus_secret|passwordHash|sessionToken/);
  });

  it("deletes the account and everything tied to it, after exact confirmation", async () => {
    const person = await fx.member({ plan: "MEMBER" });
    const clip = await fx.video();
    await prisma.progress.create({ data: { userId: person.id, videoId: clip.id } });
    await prisma.practiceDay.create({
      data: { userId: person.id, videoId: clip.id, day: new Date("2026-01-01"), seconds: 5 },
    });
    await fx.signInAs(person);

    expect((await member.deleteAccount("something else")).ok).toBe(false);
    expect(await fx.redirectOf(member.deleteAccount(person.email.toUpperCase()))).toBe("/?deleted=1");
    for (const count of [
      prisma.user.count(), prisma.session.count(), prisma.progress.count(), prisma.practiceDay.count(),
    ]) {
      expect(await count).toBe(0);
    }
    expect(await prisma.video.count()).toBe(1);
  });

  it("will not delete an account Stripe would keep charging", async () => {
    const person = await fx.member();
    await prisma.subscription.create({
      data: { userId: person.id, provider: "stripe", plan: "MEMBER", status: "ACTIVE" },
    });
    await fx.signInAs(person);
    expect((await member.deleteAccount(person.email)).ok).toBe(false);
  });
});
