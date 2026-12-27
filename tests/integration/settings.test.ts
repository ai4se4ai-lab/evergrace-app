import { generateKeyPairSync } from "node:crypto";
import { createServer, type AddressInfo, type Server, type Socket } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// What the server was "started with". The port is filled in once it is known.
vi.hoisted(() => {
  process.env.SMTP_HOST = "127.0.0.1";
  process.env.SMTP_USER = "studio";
  process.env.SMTP_PASS = "right";
  process.env.SMTP_FROM = "first@studio.example";
});

import * as actions from "@/actions/admin-settings";
import { hashPassword } from "@/lib/auth";
import { createBillingProvider, upgradesAvailable } from "@/lib/billing";
import { prisma } from "@/lib/db";
import { emailConfigured, env } from "@/lib/env";
import { sendEmail } from "@/lib/mail";
import { getSettingGroups, loadSettings, seal, unseal } from "@/lib/settings";
import * as fx from "../setup/fixtures";

/** Enough of a mail server: takes only the password "right", and no sender at "banned". */
const received: { from: string; to: string }[] = [];
const logins: string[] = [];
let mail: Server;
const open = new Set<Socket>();
beforeAll(async () => {
  mail = createServer((socket) => {
    open.add(socket);
    let from = "", to = "", body = false;
    const say = (line: string) => socket.write(`${line}\r\n`);
    say("220 test");
    socket.on("error", () => undefined).on("close", () => open.delete(socket)).on("data", (data) => {
      for (const line of data.toString().split("\r\n").filter(Boolean)) {
        if (body) {
          if (line === ".") { body = false; received.push({ from, to }); say("250 ok"); }
        } else if (/^EHLO/i.test(line)) { say("250-test"); say("250 AUTH PLAIN"); }
        else if (/^AUTH PLAIN /i.test(line)) {
          const password = Buffer.from(line.slice(11), "base64").toString().split("\0")[2];
          logins.push(password);
          say(password === "right" ? "235 ok" : "535 no");
        } else if (/^MAIL FROM/i.test(line)) { from = /<(.*?)>/.exec(line)![1]; say(from.includes("banned") ? "550 no" : "250 ok"); }
        else if (/^RCPT TO/i.test(line)) { to = /<(.*?)>/.exec(line)![1]; say("250 ok"); }
        else if (/^DATA/i.test(line)) { body = true; say("354 go"); }
        else if (/^QUIT/i.test(line)) { say("221 bye"); socket.end(); }
        else say("250 ok");
      }
    });
  });
  await new Promise<void>((done) => mail.listen(0, "127.0.0.1", done));
  process.env.SMTP_PORT = String((mail.address() as AddressInfo).port);
});
afterAll(() => { for (const socket of open) socket.destroy(); mail.close(); });

const PASSWORD = "a long staff password";
let boss: { id: string; email: string };
const port = () => process.env.SMTP_PORT!;
const email = (values: object = {}) => ({
  groups: ["email"], action: "change",
  values: { SMTP_HOST: "127.0.0.1", SMTP_PORT: port(), SMTP_SECURE: "false", SMTP_USER: "studio", SMTP_PASS: "", SMTP_FROM: "first@studio.example", ...values },
});
const only = (action: "off" | "original", ...groups: string[]) => ({ groups, action });
async function review(input: unknown) {
  const result = await actions.checkSettings(input);
  if (!result.ok) throw new Error(result.message);
  return result.review;
}
/** Checks, then confirms, as the page does. */
async function save(input: unknown, password = PASSWORD) {
  const { stamp } = await review(input);
  return actions.saveSettings(input, { stamp, password });
}

beforeEach(async () => {
  vi.restoreAllMocks();
  await fx.reset();
  await loadSettings();
  received.length = logins.length = 0;
  boss = await fx.staff({ passwordHash: await hashPassword(PASSWORD) });
  await fx.signInAs(boss);
});

describe("who may", () => {
  it.each(Object.keys(actions) as (keyof typeof actions)[])("%s refuses everyone but staff", async (name) => {
    const run = () => actions[name](email(), { stamp: "", password: PASSWORD });
    await fx.signInAs(null);
    await expect(run()).rejects.toThrow(/signed in/);
    await fx.signInAs(await fx.member());
    await expect(run()).rejects.toThrow(/Administrator/);
  });

  it("asks for the password again, and stops guessing", async () => {
    const input = email({ SMTP_FROM: "new@studio.example" });
    for (let i = 0; i < 5; i += 1) expect((await save(input, "wrong")).message).toMatch(/isn’t your password/);
    expect((await save(input)).message).toMatch(/Too many/);
    expect(env.email.from).toBe("first@studio.example");
    expect(await prisma.setting.count()).toBe(0);
  });
});

describe("email", () => {
  it("is tried out without being changed, then used at once", async () => {
    const input = email({ SMTP_FROM: "EverGrace <new@studio.example>" });
    const found = await review(input);
    expect(found).toMatchObject({ problems: [], changes: [{ name: "SMTP_FROM", from: "first@studio.example", to: "EverGrace <new@studio.example>" }] });
    expect(found.passed).toHaveLength(2);
    expect(received).toEqual([{ from: "new@studio.example", to: boss.email }]);
    expect(env.email.from).toBe("first@studio.example");

    expect(await actions.saveSettings(input, { stamp: found.stamp, password: PASSWORD })).toMatchObject({ ok: true });
    await sendEmail({ to: "member@example.com", subject: "Hello", text: "Hi" });
    // One test message and one real one: saving does not send another.
    expect(received.slice(1)).toEqual([{ from: "new@studio.example", to: "member@example.com" }]);
    // Only what differs from the server's own values is kept.
    expect((await prisma.setting.findMany()).map(({ name }) => name)).toEqual(["SMTP_FROM"]);
  });

  it.each([
    ["a wrong password", { SMTP_PASS: "nope" }, /refused that username or password/],
    ["a port nobody answers", { SMTP_PORT: "1" }, /didn’t answer/],
    ["a port that is no number", { SMTP_PORT: "mail" }, /1 to 65535/],
    ["the wrong encryption", { SMTP_SECURE: "true" }, /encryption|didn’t answer/],
    ["a sender the server refuses", { SMTP_FROM: "x@banned.example" }, /refused to send from/],
    ["a sender that is no address", { SMTP_FROM: "EverGrace" }, /sender should be/],
    ["no server", { SMTP_HOST: "" }, /Still needed: Mail server/],
    ["a password without a username", { SMTP_USER: "", SMTP_PASS: "right" }, /Still needed: Username/],
  ])("refuses %s", async (_, values, reason) => {
    const { problems } = await review(email(values));
    expect(problems.join(" ")).toMatch(reason);
    // Saying yes anyway does not help. Without a test message, a refused sender passes.
    if (!("SMTP_FROM" in values && values.SMTP_FROM.includes("@"))) expect((await save(email(values))).ok).toBe(false);
  });

  it("does not hand the saved password to a different server", async () => {
    const { problems } = await review(email({ SMTP_HOST: "localhost" }));
    expect(problems.join()).toMatch(/Type the mail password again/);
    expect(logins).toEqual([]);
    expect((await review(email({ SMTP_HOST: "localhost", SMTP_PASS: "right" }))).problems).toEqual([]);
  });

  it("can be turned off, and brought back exactly", async () => {
    expect((await review(only("off", "email"))).warnings.join()).toMatch(/can’t get sign-in links/);
    expect(await save(only("off", "email"))).toMatchObject({ ok: true });
    expect(emailConfigured()).toBe(false);

    const back = await review(only("original", "email"));
    expect(back.problems).toEqual([]);
    expect(back.changes.find(({ name }) => name === "SMTP_PASS")).toMatchObject({ from: "Empty", to: "The original value" });
    expect(await save(only("original", "email"))).toMatchObject({ ok: true });
    expect(env.email).toMatchObject({ smtpHost: "127.0.0.1", smtpUser: "studio", smtpPass: "right", from: "first@studio.example" });
    expect(await prisma.setting.count()).toBe(0);
  });

  it("goes back even when the original no longer works, but says so", async () => {
    await save(email({ SMTP_FROM: "new@studio.example" }));
    const original = process.env.SMTP_PASS;
    process.env.SMTP_PASS = "expired";
    try {
      const found = await review(only("original", "email"));
      expect(found.problems).toEqual([]);
      expect(found.warnings.join()).toMatch(/as it was originally.*refused/);
      expect(await save(only("original", "email"))).toMatchObject({ ok: true });
    } finally {
      process.env.SMTP_PASS = original;
    }
  });
});

describe("keeping them safe", () => {
  it("encrypts them, and never sends or logs a secret", async () => {
    // The only way to a new password here: the server accepts "right" with spaces trimmed.
    process.env.SMTP_PASS = "older";
    try {
      await save(email({ SMTP_PASS: " right " }));
      const [row] = await prisma.setting.findMany();
      expect(row).toMatchObject({ name: "SMTP_PASS", changedBy: boss.email });
      expect(row.sealed).not.toContain("right");
      expect(env.email.smtpPass).toBe("right");
      expect(JSON.stringify([await getSettingGroups(), await prisma.auditLog.findMany()])).not.toMatch(/right|older/);
      expect(await prisma.auditLog.findFirst()).toMatchObject({ action: "Changed settings", target: "Email delivery", detail: "SMTP_PASS" });
    } finally {
      process.env.SMTP_PASS = "right";
    }
  });

  it("ties each value to its name, and falls back when one cannot be read", async () => {
    expect(unseal("SMTP_FROM", seal("SMTP_FROM", "ü"))).toBe("ü");
    expect(() => unseal("SMTP_HOST", seal("SMTP_FROM", "x"))).toThrow();
    const complaint = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await prisma.setting.createMany({
      data: [
        { name: "SMTP_FROM", sealed: "damaged", changedBy: "x" },
        // Not ours to change from here, whatever the table says.
        { name: "AUTH_SECRET", sealed: seal("AUTH_SECRET", "mine"), changedBy: "x" },
      ],
    });
    await loadSettings();
    expect(complaint).toHaveBeenCalledOnce();
    expect(env.email.from).toBe("first@studio.example");
    expect(env.authSecret).toBe("test-secret");
  });

  it("refuses a confirmation of something that has changed since", async () => {
    const input = email({ SMTP_FROM: "mine@studio.example" });
    const { stamp } = await review(input);
    await save(email({ SMTP_FROM: "theirs@studio.example" }));
    expect((await actions.saveSettings(input, { stamp, password: PASSWORD })).message).toMatch(/Someone changed/);
    expect(env.email.from).toBe("theirs@studio.example");
  });

  it("refuses unknown groups and line breaks, and ignores names that aren’t its own", async () => {
    expect((await actions.checkSettings({ groups: ["database"], action: "off" })).ok).toBe(false);
    expect((await actions.checkSettings(email({ SMTP_FROM: "a@b.example\r\nBcc: c@d.example" }))).ok).toBe(false);
    expect((await review(email({ AUTH_SECRET: "x", STRIPE_API_BASE: "https://evil.example" }))).problems).toEqual(["Nothing would change."]);
  });
});

describe("Stripe", () => {
  const values = { STRIPE_SECRET_KEY: "sk_test_1", STRIPE_WEBHOOK_SECRET: "whsec_1", STRIPE_PRO_MONTHLY_PRICE_ID: "price_m", STRIPE_PROPLUS_MONTHLY_PRICE_ID: "price_p", BILLING_TEST_MODE: "false" };
  const stripe = (over: object = {}) => ({ groups: ["billing"], action: "change", values: { ...values, ...over } });
  const prices = (over: object = {}, status = 200) =>
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) =>
      Response.json({ active: true, unit_amount: String(url).endsWith("price_m") ? 900 : 1900, currency: "usd", recurring: { interval: "month", interval_count: 1 }, ...over }, { status }));

  it("takes over from test billing once its prices check out, and can be undone", async () => {
    const asked = prices();
    expect(createBillingProvider().name).toBe("local");
    const found = await review(stripe());
    expect(found.problems).toEqual([]);
    expect(found.warnings.join()).toMatch(/test key.*webhook secret can’t be tried/);
    expect(JSON.stringify(found)).not.toMatch(/sk_test_1|whsec_1/);
    expect(asked.mock.calls.map(([url]) => url)).toEqual(["https://api.stripe.com/v1/prices/price_m", "https://api.stripe.com/v1/prices/price_p"]);
    expect(await save(stripe())).toMatchObject({ ok: true });
    expect(createBillingProvider().name).toBe("stripe");

    const payer = await fx.member();
    await prisma.subscription.create({ data: { userId: payer.id, provider: "stripe", plan: "MEMBER", status: "ACTIVE" } });
    expect((await review(only("original", "billing"))).warnings.join()).toMatch(/1 member pays through Stripe now/);
    await save(only("original", "billing"));
    expect(createBillingProvider().name).toBe("local");
    expect(upgradesAvailable()).toBe(true);
  });

  it.each([
    ["part of it", { STRIPE_WEBHOOK_SECRET: "" }, {}, 200, /Still needed: Stripe webhook secret/],
    ["the same price twice", { STRIPE_PROPLUS_MONTHLY_PRICE_ID: "price_m" }, {}, 200, /same price/],
    ["a publishable key", { STRIPE_SECRET_KEY: "pk_test_1" }, {}, 200, /sk_/],
    ["a key Stripe refuses", {}, {}, 401, /refused the secret key/],
    ["an unknown price", {}, {}, 404, /no such price/],
    ["an archived price", {}, { active: false }, 200, /archived/],
    ["a yearly price", {}, { recurring: { interval: "year" } }, 200, /once a month/],
  ])("refuses %s", async (_, over, answer, status, reason) => {
    prices(answer, status);
    expect((await review(stripe(over))).problems.join()).toMatch(reason);
  });

  it("points out a price that differs from the one on the site", async () => {
    prices({ unit_amount: 1200 });
    expect((await review(stripe())).warnings.join()).toMatch(/charge 12\.00 USD for the Member plan, but this site says \$9/);
  });

  it("turns free upgrades off without a restart", async () => {
    await save(only("off", "billing"));
    expect(upgradesAvailable()).toBe(false);
  });
});

describe("Mux and Sentry", () => {
  const signing = Buffer.from(
    generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs1", format: "pem" }) as string,
  ).toString("base64");
  const mux = (over: object = {}) => ({
    groups: ["video"], action: "change",
    values: { MUX_TOKEN_ID: "id", MUX_TOKEN_SECRET: "s", MUX_WEBHOOK_SECRET: "w", MUX_SIGNING_KEY_ID: "k", MUX_SIGNING_PRIVATE_KEY: signing, ...over },
  });

  it("tries the token and the signing key", async () => {
    const answer = vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ data: [] }));
    expect(await review(mux())).toMatchObject({ problems: [], passed: [expect.stringMatching(/signing/), expect.stringMatching(/token/)] });
    expect((await review(mux({ MUX_SIGNING_PRIVATE_KEY: "bm8=" }))).problems.join()).toMatch(/can’t be read/);
    expect((await review(mux({ MUX_WEBHOOK_SECRET: "" }))).problems.join()).toMatch(/Mux webhook secret/);
    answer.mockImplementation(async () => new Response("", { status: 401 }));
    expect((await review(mux())).problems.join()).toMatch(/refused the token/);
  });

  it("sends Sentry a test error, and resets several groups at once", async () => {
    const sentry = (SENTRY_DSN: string) => ({ groups: ["errors"], action: "change", values: { SENTRY_DSN } });
    const answer = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("", { status: 403 }));
    expect((await review(sentry("https://sentry.example"))).problems.join()).toMatch(/isn’t a Sentry address/);
    expect((await review(sentry("https://key@sentry.example/1"))).problems.join()).toMatch(/didn’t accept/);
    answer.mockImplementation(async () => new Response("{}"));
    await save(sentry("https://key@sentry.example/1"));
    await save(email({ SMTP_FROM: "new@studio.example" }));
    expect(env.sentryDsn).toBe("https://key@sentry.example/1");

    const all = only("original", "email", "errors");
    expect((await review(all)).changes.map(({ name }) => name)).toEqual(["SMTP_FROM", "SENTRY_DSN"]);
    await save(all);
    expect(env.sentryDsn).toBeUndefined();
    expect(await prisma.setting.count()).toBe(0);
  });
});
