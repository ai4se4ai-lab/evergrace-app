import "server-only";

import { prisma } from "./db";
import type { MemberStatus, Plan, VideoStatus } from "./domain";
import { localDay, shiftDay, weeklyMinutes } from "./practice";
import { getRoster } from "./queries";

const DAY = 86_400_000;

/** Everything on the console's first page. */
export async function getAdminOverview(now = new Date()) {
  const today = localDay(now, "UTC");
  const since = (days: number) => new Date(`${shiftDay(today, -days)}T00:00:00Z`);
  const byMembers = { user: { role: "MEMBER" } };

  const [roster, days, top, statuses, undelivered, pastDue, activity] = await Promise.all([
    // The members list itself, so the counts here match the lists they link to.
    getRoster({}),
    prisma.practiceDay.groupBy({
      by: ["day"],
      where: { ...byMembers, day: { gte: since(55) } },
      _sum: { seconds: true },
    }),
    prisma.practiceDay.groupBy({
      by: ["videoId"],
      where: { ...byMembers, day: { gte: since(29) } },
      _sum: { seconds: true },
      orderBy: { _sum: { seconds: "desc" } },
      take: 5,
    }),
    prisma.video.groupBy({ by: ["status"], _count: true }),
    prisma.outboxEvent.count({ where: { status: "DEAD" } }),
    prisma.subscription.findMany({
      where: { status: "PAST_DUE" },
      orderBy: { updatedAt: "desc" },
      take: 3,
      select: { user: { select: { id: true, name: true, email: true } } },
    }),
    prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 6 }),
  ]);
  const titles = await prisma.video.findMany({
    where: { id: { in: top.map((row) => row.videoId) } },
    select: { id: true, title: true },
  });

  const weekly = weeklyMinutes(
    days.map((row) => ({ day: row.day.toISOString().slice(0, 10), seconds: row._sum.seconds ?? 0 })),
    today,
  );
  const videos = Object.fromEntries(statuses.map((row) => [row.status, row._count])) as Partial<Record<VideoStatus, number>>;
  const count = (test: (row: (typeof roster)[number]) => boolean) => roster.filter(test).length;
  const status = (value: MemberStatus) => count((row) => row.status === value);
  const plan = (value: Plan) => count((row) => row.plan === value);

  return {
    members: {
      total: roster.length,
      joined30: count((row) => +row.joined >= +now - 30 * DAY),
      active7: count((row) => +row.lastActiveAt >= +now - 7 * DAY),
      byStatus: { ACTIVE: status("ACTIVE"), AT_RISK: status("AT_RISK"), INACTIVE: status("INACTIVE") },
      byPlan: { BASIC: plan("BASIC"), MEMBER: plan("MEMBER"), PREMIUM: plan("PREMIUM") },
      newest: [...roster].sort((a, b) => +b.joined - +a.joined).slice(0, 5),
    },
    weekly,
    topVideos: top.map((row) => ({
      id: row.videoId,
      title: titles.find((video) => video.id === row.videoId)?.title ?? "",
      minutes: Math.round((row._sum.seconds ?? 0) / 60),
    })),
    videos,
    undelivered,
    pastDue: pastDue.map(({ user }) => ({ id: user.id, name: user.name ?? user.email })),
    activity,
  };
}
