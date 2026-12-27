import { beforeEach, describe, expect, it, vi } from "vitest";

// A site where nothing optional is set, and Mux was only started on.
vi.hoisted(() => {
  process.env.BILLING_TEST_MODE = "";
  process.env.MUX_TOKEN_ID = "id";
});

import { requestUploadTarget } from "@/actions/admin";
import { inviteStaff, sendAnnouncement } from "@/actions/admin-people";
import { requestMagicLink, requestPasswordReset } from "@/actions/auth";
import { confirmLocalPlanChange, startPlanChange } from "@/actions/billing";
import { updateNotificationSettings } from "@/actions/member";
import { activateLocalPlan } from "@/lib/billing/service";
import { prisma } from "@/lib/db";
import * as fx from "../setup/fixtures";

const planOf = async (id: string) => (await prisma.user.findUniqueOrThrow({ where: { id } })).plan;

beforeEach(async () => {
  await fx.reset();
  vi.stubEnv("NODE_ENV", "production");
  vi.spyOn(console, "info").mockImplementation(() => undefined);
});

describe("paid plans without Stripe", () => {
  it("says so instead of upgrading, by either route", async () => {
    const person = await fx.member();
    await fx.signInAs(person);
    const { setup } = await startPlanChange({ plan: "PREMIUM" });
    expect(setup.title).toContain("aren’t available");
    // Members are not told the names of the server's settings.
    expect(setup.settings).toBeUndefined();
    await expect(confirmLocalPlanChange({ plan: "PREMIUM" })).rejects.toThrow("not set up");
    expect(await planOf(person.id)).toBe("BASIC");
    expect(await prisma.invoice.count()).toBe(0);
  });

  it("still lets a member move down", async () => {
    const person = await fx.member();
    await activateLocalPlan(person.id, "PREMIUM");
    await fx.signInAs(person);
    expect(await fx.redirectOf(startPlanChange({ plan: "BASIC" }))).toBe("/account/confirm?plan=BASIC");
    expect(await fx.redirectOf(confirmLocalPlanChange({ plan: "BASIC" }))).toBe("/account?changed=1");
  });

  it("does not pretend to cancel a plan Stripe still charges for", async () => {
    const person = await fx.member();
    await prisma.user.update({ where: { id: person.id }, data: { plan: "PREMIUM" } });
    await prisma.subscription.create({
      data: { userId: person.id, provider: "stripe", plan: "PREMIUM", status: "ACTIVE" },
    });
    await fx.signInAs(person);
    expect(await startPlanChange({ plan: "BASIC" })).toHaveProperty("setup");
    await expect(confirmLocalPlanChange({ plan: "BASIC" })).rejects.toThrow();
    expect(await planOf(person.id)).toBe("PREMIUM");
  });
});

describe("email that isn't set up", () => {
  it("never says a sign-in link was sent", async () => {
    const result = await requestMagicLink(null, fx.form({ email: "a@example.com" }));
    expect(result).toMatchObject({ ok: false, setup: { title: "We can’t send email yet" } });
    expect(result.devUrl).toBeUndefined();
  });

  it("answers a password reset alike for staff and strangers", async () => {
    const boss = await fx.staff();
    const known = await requestPasswordReset(null, fx.form({ email: boss.email }));
    expect(known).toMatchObject({ ok: false, setup: expect.anything() });
    expect(await requestPasswordReset(null, fx.form({ email: "nobody@example.com" }))).toEqual(known);
  });

  it("tells staff which settings are missing", async () => {
    await fx.signInAs(await fx.staff());
    const settings = ["SMTP_HOST", "SMTP_USER", "SMTP_PASS"];
    expect((await inviteStaff({ email: "x@work.example", name: "Xavier" })).setup?.settings).toEqual(settings);
    const sent = await sendAnnouncement({ title: "Hello", body: "News for everyone", audience: "ALL" });
    expect(sent).toMatchObject({ ok: true, setup: { settings } });
  });

  it("warns a member who asks for email, and only then", async () => {
    await fx.signInAs(await fx.member());
    expect((await updateNotificationSettings({ notifyInApp: true, notifyEmail: true })).setup).toBeDefined();
    expect((await updateNotificationSettings({ notifyInApp: true, notifyEmail: false })).setup).toBeUndefined();
  });
});

it("refuses an upload to a half-configured Mux, naming what is missing", async () => {
  await fx.signInAs(await fx.staff());
  expect(await requestUploadTarget()).toMatchObject({
    setup: { settings: ["MUX_TOKEN_SECRET", "MUX_WEBHOOK_SECRET", "MUX_SIGNING_KEY_ID", "MUX_SIGNING_PRIVATE_KEY"] },
  });
});
