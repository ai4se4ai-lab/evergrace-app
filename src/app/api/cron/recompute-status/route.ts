import { NextResponse, type NextRequest } from "next/server";

import { applyDueChanges } from "@/lib/billing/service";
import { prisma } from "@/lib/db";
import { deriveMemberStatus } from "@/lib/domain";
import { env } from "@/lib/env";
import { drainOutbox } from "@/lib/events/outbox";
import { secretsMatch } from "@/lib/secrets";
import { pruneExpired } from "@/lib/worker";

/**
 * Maintenance for hosts where the in-process worker cannot run (serverless), and
 * a daily status report everywhere (spec §6.9). Applies due billing changes,
 * delivers waiting events and prunes what has expired. Accepts `x-cron-secret`,
 * or `Authorization: Bearer`, which is what Vercel sends.
 */
export async function POST(request: NextRequest) {
  const provided =
    request.headers.get("x-cron-secret") ??
    request.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!env.cronSecret || !provided || !secretsMatch(provided, env.cronSecret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const now = new Date();
  const members = await prisma.user.findMany({
    where: { role: "MEMBER" },
    select: { id: true, lastActiveAt: true, progress: { select: { percent: true } } },
  });

  const counts = { ACTIVE: 0, AT_RISK: 0, INACTIVE: 0 };
  for (const member of members) {
    const averageProgress =
      member.progress.length > 0
        ? Math.round(
            member.progress.reduce((sum, p) => sum + p.percent, 0) / member.progress.length,
          )
        : 0;
    counts[deriveMemberStatus({ lastActiveAt: member.lastActiveAt, averageProgress }, now)] += 1;
  }

  const billing = await applyDueChanges(now);
  const events = await drainOutbox({ limit: 200 });
  const pruned = await pruneExpired(now);

  return NextResponse.json({
    ranAt: now.toISOString(),
    members: members.length,
    statuses: counts,
    billing,
    events,
    pruned,
  });
}

/** Schedulers that can only send GET. */
export const GET = POST;
