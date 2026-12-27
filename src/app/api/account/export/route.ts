import { NextResponse } from "next/server";

import { getViewer } from "@/lib/auth";
import { prisma } from "@/lib/db";

/** A member's own data, as one JSON file (AUT-6). */
export async function GET() {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const title = { select: { title: true } };
  const data = await prisma.user.findUniqueOrThrow({
    where: { id: viewer.id },
    select: {
      email: true, name: true, username: true, avatar: true, age: true, plan: true, track: true, timezone: true,
      createdAt: true, lastActiveAt: true, notifyInApp: true, notifyEmail: true, preferences: true,
      healthAnswers: { omit: { id: true, userId: true } },
      subscription: { omit: { id: true, userId: true } },
      invoices: { omit: { id: true, userId: true } },
      progress: { omit: { id: true, userId: true }, include: { video: title } },
      practiceDays: { omit: { userId: true }, include: { video: title } },
      moodCheckIns: { omit: { id: true, userId: true } },
      savedVideos: { omit: { id: true, userId: true }, include: { video: title } },
      lessonCompletions: { select: { completedAt: true, lesson: title } },
      follows: {
        select: {
          createdAt: true,
          category: { select: { name: true } },
          master: { select: { name: true } },
          level: { select: { name: true } },
        },
      },
      classes: { select: { createdAt: true, event: { select: { title: true } } } },
      notifications: { select: { title: true, reason: true, read: true, createdAt: true, video: title } },
    },
  });
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": 'attachment; filename="evergrace-my-data.json"',
      "Cache-Control": "private, no-store",
    },
  });
}
