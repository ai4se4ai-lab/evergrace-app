import { beforeEach, describe, expect, it, vi } from "vitest";

import * as account from "@/actions/account";
import * as people from "@/actions/admin-people";
import * as auth from "@/actions/auth";
import * as member from "@/actions/member";
import { GET as readAvatar } from "@/app/api/account/avatar/[name]/route";
import { PUT as uploadAvatar } from "@/app/api/account/avatar/route";
import { GET as callback } from "@/app/api/auth/callback/route";
import { consumeMagicLink, getViewer, hashPassword, issueMagicLink, issueStaffToken } from "@/lib/auth";
import { prisma } from "@/lib/db";
import * as fx from "../setup/fixtures";

const mail = vi.hoisted(() => ({ on: false, fail: false, sent: [] as { to: string; subject: string; text: string }[] }));
vi.mock("@/lib/mail", async (original) => {
  const real = await original<typeof import("@/lib/mail")>();
  return {
    ...real,
    sendEmail: async (message: { to: string; subject: string; text: string }) => {
      if (mail.fail) throw new Error("The mail server is away.");
      mail.sent.push(message);
      return { delivered: mail.on };
    },
  };
});
vi.mock("@/lib/env", async (original) => {
  const real = await original<typeof import("@/lib/env")>();
  return { ...real, emailConfigured: () => mail.on };
});

const PASSWORD = "a-long-enough-password";
const NEW_PASSWORD = "another-long-password";
const tokenIn = (url: string | undefined) => new URL(url!).searchParams.get("token")!;
const linkTo = (address: string, subject: RegExp) =>
  tokenIn(mail.sent.filter(({ to, subject: line }) => to === address && subject.test(line)).at(-1)!.text.match(/https?:\/\/\S+/)![0]);
const user = (id: string) => prisma.user.findUniqueOrThrow({ where: { id } });

beforeEach(async () => {
  await fx.reset();
  Object.assign(mail, { on: true, fail: false, sent: [] });
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

async function signedIn(data: Parameters<typeof fx.member>[0] = {}) {
  const person = await fx.member({ email: "old@example.com", ...data });
  await fx.signInAs(person);
  return person;
}

describe("ACT-1 a new address counts only once its owner confirms it", () => {
  it("keeps the old address until then, and tells both", async () => {
    const person = await signedIn();
    expect(await account.changeEmail({ email: " New@Example.com " })).toMatchObject({ ok: true });
    expect((await user(person.id)).email).toBe("old@example.com");
    expect(mail.sent.map(({ to }) => to)).toEqual(["new@example.com", "old@example.com"]);

    const stale = await issueMagicLink("old@example.com");
    expect(stale.delivered).toBe(true);
    const token = linkTo("new@example.com", /Confirm/);
    expect(await fx.redirectOf(account.confirmEmail(token))).toBe("/account?email=changed");
    expect((await user(person.id)).email).toBe("new@example.com");
    expect(await account.confirmEmail(token)).toMatchObject({ ok: false });
    // A sign-in link already in the old inbox no longer opens anything.
    expect(await consumeMagicLink(linkTo("old@example.com", /sign-in link/))).toBeNull();
    expect(await prisma.user.count()).toBe(1);
  });

  it("needs both the signed-in owner and the emailed link", async () => {
    const person = await signedIn();
    await account.changeEmail({ email: "new@example.com" });
    const token = linkTo("new@example.com", /Confirm/);

    await fx.signInAs(null);
    await expect(account.confirmEmail(token)).rejects.toThrow();
    await fx.signInAs(await fx.member());
    expect(await account.confirmEmail(token)).toMatchObject({ ok: false });
    await fx.signInAs(person);
    const [id] = token.split(".");
    for (const forged of ["", "nonsense", id, `${id}.${"0".repeat(64)}`, linkTo("old@example.com", /asked to change/)]) {
      expect(await account.confirmEmail(forged)).toMatchObject({ ok: false });
    }
    await prisma.emailChange.updateMany({ data: { expires: new Date(Date.now() - 1) } });
    expect(await account.confirmEmail(token)).toMatchObject({ ok: false });
    expect((await user(person.id)).email).toBe("old@example.com");
  });

  it("does not say that an address belongs to someone else, but tells them", async () => {
    await fx.member({ email: "taken@example.com" });
    await signedIn();
    const [free, taken] = [await account.changeEmail({ email: "free@example.com" }), await account.changeEmail({ email: "taken@example.com" })];
    expect(taken.message!.replace("taken", "free")).toBe(free.message);
    expect(mail.sent.find(({ to }) => to === "taken@example.com")!.subject).toMatch(/already has/);
    expect(mail.sent.find(({ to }) => to === "taken@example.com")!.text).not.toContain("token=");
  });

  it("refuses an address someone else took in the meantime", async () => {
    await signedIn();
    await account.changeEmail({ email: "new@example.com" });
    await fx.member({ email: "new@example.com" });
    expect(await account.confirmEmail(linkTo("new@example.com", /Confirm/))).toMatchObject({ ok: false, message: expect.stringContaining("can’t be used") });
  });

  it("can be cancelled or sent again, and one new address replaces another", async () => {
    await signedIn();
    await account.changeEmail({ email: "one@example.com" });
    const first = linkTo("one@example.com", /Confirm/);
    expect((await account.resendEmailChange()).ok).toBe(true);
    expect(linkTo("one@example.com", /Confirm/)).toBe(first);
    // Only one notice, however often it is sent again.
    expect(mail.sent.filter(({ to }) => to === "old@example.com")).toHaveLength(1);
    await account.changeEmail({ email: "two@example.com" });
    expect(await account.confirmEmail(first)).toMatchObject({ ok: false });
    await account.cancelEmailChange();
    expect(await account.confirmEmail(linkTo("two@example.com", /Confirm/))).toMatchObject({ ok: false });
    expect(await account.resendEmailChange()).toMatchObject({ ok: false });
  });

  it("changes nothing when the email can’t be sent, and limits how many are", async () => {
    await signedIn();
    mail.fail = true;
    expect((await account.changeEmail({ email: "new@example.com" })).ok).toBe(false);
    expect(await prisma.emailChange.count()).toBe(0);
    mail.fail = false;
    const results = [];
    for (let i = 0; i < 6; i += 1) results.push((await account.changeEmail({ email: `n${i}@example.com` })).ok);
    expect(results).toEqual([true, true, true, true, true, false]);
  });

  it("refuses nonsense and the same address", async () => {
    await signedIn();
    for (const email of ["nope", "", "OLD@example.com", undefined]) {
      expect(await account.changeEmail({ email })).toMatchObject({ ok: false, field: "email" });
    }
  });
});

describe("ACT-2 the old address can take the account back", () => {
  async function stolen(data = {}) {
    const person = await signedIn(data);
    await account.changeEmail({ email: "thief@example.com", password: PASSWORD });
    return { person, undo: linkTo("old@example.com", /asked to change/), confirm: linkTo("thief@example.com", /Confirm/) };
  }

  it("before the change is confirmed", async () => {
    const { person, undo, confirm } = await stolen();
    expect(await fx.redirectOf(account.keepEmail(undo))).toBe("/keep-email?done=member");
    expect(await getViewer()).toBeNull();
    await fx.signInAs(person);
    expect(await account.confirmEmail(confirm)).toMatchObject({ ok: false });
  });

  it("for a week after it, ending every session and the password", async () => {
    const { person, undo, confirm } = await stolen({ passwordHash: await hashPassword(PASSWORD) });
    await fx.redirectOf(account.confirmEmail(confirm));
    // The thief moves on to a third address; the first notice still wins.
    await account.changeEmail({ email: "third@example.com", password: PASSWORD });
    await fx.redirectOf(account.confirmEmail(linkTo("third@example.com", /Confirm/)));
    expect((await user(person.id)).email).toBe("third@example.com");

    await fx.redirectOf(account.keepEmail(undo));
    expect(await user(person.id)).toMatchObject({ email: "old@example.com", passwordHash: null });
    expect(await prisma.session.count()).toBe(0);
    expect(await account.keepEmail(linkTo("thief@example.com", /was changed/))).toMatchObject({ ok: false });
    expect(await account.keepEmail(undo)).toMatchObject({ ok: false });
  });

  it("not after a week, nor with a made-up link", async () => {
    const { person, undo, confirm } = await stolen();
    await fx.redirectOf(account.confirmEmail(confirm));
    expect(await account.keepEmail(confirm)).toMatchObject({ ok: false });
    await prisma.emailChange.updateMany({ data: { confirmedAt: new Date(Date.now() - 8 * 86_400_000) } });
    expect(await account.keepEmail(undo)).toMatchObject({ ok: false });
    expect((await user(person.id)).email).toBe("thief@example.com");
  });

  it("because nobody can open a new account on it meanwhile", async () => {
    const { undo, confirm, person } = await stolen();
    await fx.redirectOf(account.confirmEmail(confirm));
    await issueMagicLink("old@example.com");
    const response = await callback(fx.http(`/api/auth/callback?token=${linkTo("old@example.com", /sign-in link/)}`));
    expect(response.headers.get("location")).toBe("http://localhost:3000/login?error=moved");

    await fx.signInAs(await fx.staff());
    expect((await people.inviteStaff({ email: "old@example.com", name: "Someone" })).ok).toBe(false);
    expect(await prisma.user.count({ where: { email: "old@example.com" } })).toBe(0);
    await fx.redirectOf(account.keepEmail(undo));
    expect((await user(person.id)).email).toBe("old@example.com");
  });
});

describe("ACT-3 passwords", () => {
  it("a member adds one, signs in with it by email or username, and removes it", async () => {
    const person = await signedIn({ track: "SEATED" });
    expect(await account.changePassword({ password: "short", confirm: "short" })).toMatchObject({ field: "password" });
    expect(await account.changePassword({ password: PASSWORD, confirm: "x" })).toMatchObject({ field: "confirm" });
    expect((await account.changePassword({ password: PASSWORD, confirm: PASSWORD })).ok).toBe(true);
    expect(mail.sent.at(-1)).toMatchObject({ to: person.email, subject: expect.stringContaining("added") });
    expect((await member.updateProfile({ name: "Rosa", username: "Rosa.K" })).ok).toBe(true);

    await fx.signInAs(null);
    const signIn = (email: string, password = PASSWORD, next = "") => auth.passwordSignIn(null, fx.form({ email, password, next }));
    expect(await fx.redirectOf(signIn("OLD@example.com"))).toBe("/dashboard");
    expect(await fx.redirectOf(signIn("rosa.k", PASSWORD, "/library"))).toBe("/library");
    expect(await fx.redirectOf(signIn("rosa.k", PASSWORD, "//evil.example"))).toBe("/dashboard");
    expect((await signIn("rosa.k", "wrong-password")).ok).toBe(false);
    // A member's password never opens the console.
    expect((await auth.adminSignIn(null, fx.form({ email: "rosa.k", password: PASSWORD }))).ok).toBe(false);

    expect(await account.removePassword({ current: "wrong" })).toMatchObject({ ok: false, field: "current" });
    expect((await account.removePassword({ current: PASSWORD })).ok).toBe(true);
    expect((await signIn("rosa.k")).ok).toBe(false);
  });

  it("asks for the current one, limits guesses, and signs out other devices", async () => {
    const person = await signedIn({ passwordHash: await hashPassword(PASSWORD) });
    await prisma.session.create({ data: { userId: person.id, sessionToken: "other", expires: new Date(Date.now() + 1e8) } });
    const change = (current?: string) => account.changePassword({ current, password: NEW_PASSWORD, confirm: NEW_PASSWORD });
    expect(await change()).toMatchObject({ ok: false, field: "current" });
    expect(await account.changeEmail({ email: "new@example.com", password: "wrong" })).toMatchObject({ field: "password" });
    expect(mail.sent).toEqual([]);
    expect((await change(PASSWORD)).ok).toBe(true);
    expect(await prisma.session.count()).toBe(1);
    expect(await getViewer()).not.toBeNull();
    for (let i = 0; i < 5; i += 1) await change("wrong");
    expect(await change(NEW_PASSWORD)).toMatchObject({ ok: false, message: expect.stringContaining("Too many") });
  });

  it("lets someone who has just opened an emailed link choose a new one", async () => {
    await fx.member({ email: "old@example.com", passwordHash: await hashPassword(PASSWORD) });
    await issueMagicLink("old@example.com");
    await consumeMagicLink(linkTo("old@example.com", /sign-in link/));
    const change = () => account.changePassword({ password: NEW_PASSWORD, confirm: NEW_PASSWORD });
    expect((await change()).ok).toBe(true);
    await prisma.session.updateMany({ data: { createdAt: new Date(Date.now() - 16 * 60_000) } });
    expect(await change()).toMatchObject({ field: "current" });
  });

  it("does not let a suspended member in", async () => {
    await fx.member({ email: "old@example.com", passwordHash: await hashPassword(PASSWORD), suspendedAt: new Date() });
    expect((await auth.passwordSignIn(null, fx.form({ email: "old@example.com", password: PASSWORD }))).ok).toBe(false);
    expect(await prisma.session.count()).toBe(0);
  });
});

describe("ACT-4 staff", () => {
  it("change everything too, and it is logged without secrets", async () => {
    const boss = await fx.staff({ email: "boss@example.com", passwordHash: await hashPassword(PASSWORD) });
    await fx.signInAs(boss);
    expect((await member.updateProfile({ name: "The Boss", username: "boss" })).ok).toBe(true);
    expect(await account.changeEmail({ email: "chief@example.com" })).toMatchObject({ field: "password" });
    await account.changeEmail({ email: "chief@example.com", password: PASSWORD });
    expect(await fx.redirectOf(account.confirmEmail(linkTo("chief@example.com", /Confirm/)))).toBe("/admin/account?email=changed");
    expect((await account.changePassword({ current: PASSWORD, password: NEW_PASSWORD, confirm: NEW_PASSWORD })).ok).toBe(true);
    expect((await account.removePassword({ current: NEW_PASSWORD })).ok).toBe(false);
    expect(await fx.redirectOf(auth.adminSignIn(null, fx.form({ email: "boss", password: NEW_PASSWORD })))).toBe("/admin");
    const log = await prisma.auditLog.findMany({ orderBy: { createdAt: "asc" } });
    expect(log.map(({ action }) => action)).toEqual(["Asked to change their email", "Changed their email", "Changed their password"]);
    expect(JSON.stringify(log)).not.toMatch(/password"?:|another-long/);
  });

  it("cannot be created by moving a member onto an invited address", async () => {
    await issueStaffToken("INVITE", "job@example.com");
    await signedIn();
    await account.changeEmail({ email: "job@example.com" });
    expect(mail.sent.some(({ to, subject }) => to === "job@example.com" && /Confirm/.test(subject))).toBe(false);
  });
});

describe("ACT-5 usernames", () => {
  it("are one of a kind whatever the case, checked, and optional", async () => {
    await fx.member({ username: "rosa" });
    const person = await signedIn();
    const save = (username?: string) => member.updateProfile({ name: "R", username });
    expect(await save("ROSA")).toMatchObject({ ok: false, field: "username", message: expect.stringContaining("taken") });
    for (const bad of ["ab", "1abc", "a b c", "me@home", "admin", "x".repeat(31), "ros\u0430"]) {
      expect(await save(bad), bad).toMatchObject({ ok: false, field: "username" });
    }
    expect((await save("Rosa-2")).ok).toBe(true);
    await save(undefined);
    expect((await user(person.id)).username).toBe("rosa-2");
    await save("");
    expect((await user(person.id)).username).toBeNull();
    await expect(prisma.user.update({ where: { id: person.id }, data: { username: "Not OK" } })).rejects.toThrow();
  });
});

describe("ACT-6 pictures", () => {
  const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  const put = (body: BodyInit) => uploadAvatar(fx.http("/api/account/avatar", { method: "PUT", body }));
  const read = (url: string) => readAvatar(new Request("http://localhost"), { params: Promise.resolve({ name: url.split("/").pop()! }) });

  it("are shown to their owner and staff only, and replaced files are removed", async () => {
    expect((await put(PNG)).status).toBe(401);
    const person = await signedIn();
    const { url } = await (await put(PNG)).json();
    expect((await user(person.id)).avatar).toBe(url);
    const shown = await read(url);
    expect([shown.status, shown.headers.get("cache-control")]).toEqual([200, "private, max-age=600"]);

    await fx.signInAs(await fx.member());
    expect((await read(url)).status).toBe(404);
    await fx.signInAs(null);
    expect((await read(url)).status).toBe(404);
    const boss = await fx.staff();
    await fx.signInAs(boss);
    expect((await read(url)).status).toBe(200);

    await fx.signInAs(person);
    expect((await account.chooseAvatar("/avatars/crane.svg")).ok).toBe(true);
    await fx.signInAs(boss);
    expect((await read(url)).status).toBe(404);
  });

  it("refuse other files, large ones, and other addresses", async () => {
    const person = await signedIn();
    expect((await put("<svg onload=alert(1)>")).status).toBe(415);
    expect((await put(Buffer.concat([PNG, Buffer.alloc(1024 ** 2)]))).status).toBe(413);
    for (const path of ["https://evil.example/x.png", "/api/images/x.png", "/avatars/none.svg"]) {
      expect((await account.chooseAvatar(path)).ok).toBe(false);
    }
    expect((await user(person.id)).avatar).toBeNull();
  });

  it("go when the account does", async () => {
    const person = await signedIn();
    const { url } = await (await put(PNG)).json();
    await fx.redirectOf(member.deleteAccount(person.email));
    await fx.signInAs(await fx.staff());
    expect((await read(url)).status).toBe(404);
  });
});

it("ACT-7 signs out other devices, but never this one or someone else’s", async () => {
  const stranger = await fx.member();
  await fx.signInAs(stranger);
  const person = await signedIn();
  const add = (sessionToken: string) =>
    prisma.session.create({ data: { userId: person.id, sessionToken, expires: new Date(Date.now() + 1e8) } });
  const [one] = [await add("1"), await add("2"), await add("3")];
  const theirs = await prisma.session.findFirstOrThrow({ where: { userId: stranger.id } });
  await account.endSessions(theirs.id);
  expect(await prisma.session.count()).toBe(5);
  await account.endSessions(one.id);
  expect(await prisma.session.count()).toBe(4);
  await account.endSessions();
  expect(await prisma.session.count()).toBe(2);
  expect((await getViewer())?.id).toBe(person.id);
});
