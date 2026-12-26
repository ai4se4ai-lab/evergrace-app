import bcrypt from "bcryptjs";
import { expect, it } from "vitest";

import { prisma } from "@/lib/db";
import { run } from "../setup/server";

const seed = (env: Record<string, string> = {}) =>
  run("tsx", ["prisma/seed.ts"], { SEED_ADMIN_PASSWORD: "first-password", ...env });

const counts = async () => ({
  users: await prisma.user.count(),
  videos: await prisma.video.count(),
  follows: await prisma.follow.count(),
  notifications: await prisma.notification.count(),
  practice: await prisma.practiceDay.count(),
  invoices: await prisma.invoice.count(),
  ticks: await prisma.lessonCompletion.count(),
  posts: await prisma.blogPost.count(),
});

it("fills the site, and running it again keeps what people changed", async () => {
  seed();
  const before = await counts();
  const published = await prisma.video.findMany({ where: { status: "PUBLISHED" }, include: { category: true } });
  const shelves = new Set(published.map((v) => `${v.category.name}/${v.access}`));
  for (const focus of ["Balance", "Breathing", "Joint health", "Safety"]) {
    for (const access of ["FREE", "MEMBERS", "PREMIUM"]) expect(shelves).toContain(`${focus}/${access}`);
  }
  expect(published.some((v) => v.earlyAccessUntil && v.earlyAccessUntil > new Date())).toBe(true);
  // Every paid member has the subscription their plan comes from.
  expect(await prisma.user.count({ where: { role: "MEMBER", plan: { not: "BASIC" }, subscription: null } })).toBe(0);

  // A test account for each plan, so every level can be tried.
  const testers = await prisma.user.findMany({
    where: { email: { endsWith: "@evergrace.example" }, role: "MEMBER" }, orderBy: { email: "asc" }, select: { email: true, plan: true, track: true },
  });
  expect(testers).toEqual(["BASIC", "MEMBER", "PREMIUM"].map((plan) => ({
    email: `${plan.toLowerCase()}@evergrace.example`, plan, track: "ACTIVE",
  })));

  // Someone upgrades the Basic account; the next seed must not undo half of that.
  await prisma.user.update({ where: { email: "basic@evergrace.example" }, data: { plan: "MEMBER" } });

  const passwordHash = await bcrypt.hash("changed-since", 4);
  await prisma.user.updateMany({ where: { role: "ADMIN" }, data: { passwordHash } });
  seed();
  expect(await counts()).toEqual({ ...before, invoices: before.invoices + 1 });
  expect(await prisma.user.findUnique({ where: { email: "basic@evergrace.example" }, include: { subscription: true } }))
    .toMatchObject({ plan: "MEMBER", subscription: { plan: "MEMBER" } });
  expect(await prisma.user.findFirst({ where: { role: "ADMIN" } })).toMatchObject({ passwordHash });
}, 120_000);

it("can leave out the fictional members", async () => {
  await prisma.user.deleteMany();
  seed({ SEED_DEMO_MEMBERS: "false" });
  expect(await prisma.user.findMany()).toMatchObject([{ role: "ADMIN" }]);
}, 120_000);
