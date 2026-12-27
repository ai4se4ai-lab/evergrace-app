"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { destroySession, requireViewer, touchLastActive, type Viewer } from "@/lib/auth";
import { avatarKey } from "@/lib/avatars";
import { prisma } from "@/lib/db";
import { removeMedia } from "@/lib/media/storage";
import { withinLimit } from "@/lib/rate-limit";
import { emailConfigured } from "@/lib/env";
import type { SetupNotice } from "@/lib/setup";
import { canFollow, progressPercent } from "@/lib/domain";
import { creditedSeconds, localDay, normalizeTimezone } from "@/lib/practice";
import { lockFor } from "@/lib/queries";
import {
  followSchema,
  lessonCompletionSchema,
  moodSchema,
  notificationSettingsSchema,
  profileSchema,
  progressSchema,
  savedVideoSchema,
} from "@/lib/validation";

export type ActionResult = { ok: boolean; message?: string; setup?: SetupNotice; /** The field the message is about. */ field?: string };

const NOT_AVAILABLE: ActionResult = { ok: false, message: "That video isn’t available to you." };

/** A published video this member may play, or null (ACC-4). */
async function playableVideo(viewer: Viewer, videoId: string) {
  const video = await prisma.video.findUnique({ where: { id: videoId } });
  if (!video || (video.status !== "PUBLISHED" && viewer.role !== "ADMIN")) return null;
  return lockFor(video, viewer) ? null : video;
}

/** True when a row was refused because the same one already exists. */
function isDuplicate(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

/**
 * Follow or unfollow (spec §6.5). States the wanted result rather than toggling,
 * so a double tap or a repeated request lands in the same place. Following is a
 * paid feature; unfollowing always works, so a member who moves to Basic can
 * still tidy up.
 */
export async function setFollow(input: unknown): Promise<ActionResult> {
  const viewer = await requireViewer();
  const { kind, targetId, following } = followSchema.parse(input);
  const target =
    kind === "CATEGORY"
      ? { categoryId: targetId }
      : kind === "MASTER"
        ? { masterId: targetId }
        : { levelId: targetId };

  if (!following) {
    await prisma.follow.deleteMany({ where: { userId: viewer.id, kind, ...target } });
  } else {
    if (!canFollow(viewer.plan) && viewer.role !== "ADMIN") {
      return {
        ok: false,
        message: "Subscribing to skills, masters, and levels is available on the Member plan.",
      };
    }
    try {
      await prisma.follow.create({ data: { userId: viewer.id, kind, ...target } });
    } catch (error) {
      if (!isDuplicate(error)) return { ok: false, message: "That’s no longer available to follow." };
    }
  }

  revalidatePath("/dashboard");
  return { ok: true };
}

export async function recordMood(input: unknown): Promise<ActionResult> {
  const viewer = await requireViewer();
  const { score } = moodSchema.parse(input);

  await prisma.moodCheckIn.create({ data: { userId: viewer.id, score } });
  await touchLastActive(viewer.id);

  revalidatePath("/dashboard");
  return { ok: true };
}

/** Save to, or remove from, a My Library tab (subscribed | liked | favorite). */
export async function setSavedVideo(input: unknown): Promise<ActionResult> {
  const viewer = await requireViewer();
  const { videoId, kind, saved } = savedVideoSchema.parse(input);

  if (!saved) {
    await prisma.savedVideo.deleteMany({ where: { userId: viewer.id, videoId, kind } });
  } else {
    const video = await prisma.video.findFirst({ where: { id: videoId, status: "PUBLISHED" } });
    if (!video) return { ok: false, message: "That video isn’t available any more." };
    await prisma.savedVideo.createMany({
      data: { userId: viewer.id, videoId, kind },
      skipDuplicates: true,
    });
  }

  revalidatePath("/dashboard");
  return { ok: true };
}

/**
 * Watch progress, sent every ~10s while playing and on pause, end and leaving.
 * Time played and playhead position are separate: dragging the seek bar moves
 * the second but not the first (PRA-1).
 */
export async function recordProgress(input: unknown): Promise<ActionResult> {
  const viewer = await requireViewer();
  const { videoId, played, position, timezone: reported } = progressSchema.parse(input);

  const video = await playableVideo(viewer, videoId);
  if (!video) return NOT_AVAILABLE;

  const now = new Date();
  const timezone = reported ? normalizeTimezone(reported) : viewer.timezone;
  const day = new Date(`${localDay(now, timezone)}T00:00:00Z`);

  await prisma.$transaction(async (tx) => {
    // Create, then lock: two reports arriving together (pause and leave) must
    // not both be measured against the same previous one.
    await tx.progress.createMany({ data: { userId: viewer.id, videoId }, skipDuplicates: true });
    await tx.$queryRaw`
      SELECT 1 FROM "Progress" WHERE "userId" = ${viewer.id} AND "videoId" = ${videoId} FOR UPDATE`;
    const key = { userId_videoId: { userId: viewer.id, videoId } };
    const before = await tx.progress.findUniqueOrThrow({ where: key });

    const seconds = creditedSeconds(played, before.lastHeartbeatAt, now);
    const watched = before.secondsWatched + seconds;
    await tx.progress.update({
      where: key,
      data: {
        secondsWatched: watched,
        percent: Math.max(before.percent, progressPercent(watched, video.duration)),
        positionSeconds: Math.min(Math.round(position), video.duration),
        lastHeartbeatAt: now,
      },
    });
    if (seconds > 0) {
      await tx.practiceDay.upsert({
        where: { userId_videoId_day: { userId: viewer.id, videoId, day } },
        update: { seconds: { increment: seconds } },
        create: { userId: viewer.id, videoId, day, seconds },
      });
    }
    await tx.user.update({ where: { id: viewer.id }, data: { lastActiveAt: now, timezone } });
  });
  return { ok: true };
}

export async function setLessonComplete(input: unknown): Promise<ActionResult> {
  const viewer = await requireViewer();
  const { lessonId, complete } = lessonCompletionSchema.parse(input);

  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    include: { chapter: true },
  });
  if (!lesson || !(await playableVideo(viewer, lesson.chapter.videoId))) return NOT_AVAILABLE;

  if (complete) {
    await prisma.lessonCompletion.upsert({
      where: { userId_lessonId: { userId: viewer.id, lessonId } },
      update: {},
      create: { userId: viewer.id, lessonId },
    });
  } else {
    await prisma.lessonCompletion.deleteMany({ where: { userId: viewer.id, lessonId } });
  }

  await touchLastActive(viewer.id);
  revalidatePath("/dashboard");
  return { ok: true };
}

/** Marks one notification read, or all of them. */
export async function markNotificationsRead(id?: string): Promise<ActionResult> {
  const viewer = await requireViewer();
  await prisma.notification.updateMany({
    where: { userId: viewer.id, read: false, ...(id ? { id } : {}) },
    data: { read: true },
  });
  return { ok: true };
}

/** The member says they have talked to their doctor (ACC-3). */
export async function confirmSafety(): Promise<ActionResult> {
  const viewer = await requireViewer();
  await prisma.user.update({ where: { id: viewer.id }, data: { intensityClearedAt: new Date() } });
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function updateProfile(input: unknown): Promise<ActionResult> {
  const viewer = await requireViewer();
  const parsed = profileSchema.safeParse(input);
  if (!parsed.success) {
    const [issue] = parsed.error.issues;
    return { ok: false, field: String(issue.path[0]), message: issue.message };
  }

  const { name, age, username } = parsed.data;
  // Saying a name is taken reveals that it exists, so it can't be asked endlessly.
  if (username && username !== viewer.username && !(await withinLimit(`username:${viewer.id}`, 20, 15 * 60))) {
    return { ok: false, message: "Too many attempts. Please wait 15 minutes and try again." };
  }
  try {
    await prisma.user.update({
      where: { id: viewer.id },
      data: {
        name: name || null,
        username: username === undefined ? undefined : username || null,
        // Staff are not asked for their age.
        age: viewer.role === "MEMBER" ? (age ?? null) : undefined,
      },
    });
  } catch (error) {
    if (isDuplicate(error)) {
      return { ok: false, field: "username", message: "That username is taken. Please try another." };
    }
    throw error;
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Your details are saved." };
}

export async function updateNotificationSettings(input: unknown): Promise<ActionResult> {
  const viewer = await requireViewer();
  const data = notificationSettingsSchema.parse(input);
  await prisma.user.update({ where: { id: viewer.id }, data });
  revalidatePath("/", "layout");
  return {
    ok: true,
    message: "Your notification choices are saved.",
    setup:
      data.notifyEmail && !emailConfigured()
        ? {
            title: "We can’t send email yet",
            message:
              "Your choice is saved, but email hasn’t been set up on this site. Until it is, look for news under the bell at the top of the page.",
          }
        : undefined,
  };
}

/** Everything tied to the member goes with them; the schema cascades. */
export async function deleteAccount(confirmation: string): Promise<ActionResult> {
  const viewer = await requireViewer();
  if (viewer.role !== "MEMBER") return { ok: false, message: "Staff accounts are removed by other staff." };
  if (confirmation.trim().toLowerCase() !== viewer.email) {
    return { ok: false, message: "Type your email address exactly to confirm." };
  }
  const subscription = await prisma.subscription.findUnique({ where: { userId: viewer.id } });
  if (subscription?.provider === "stripe" && subscription.status !== "CANCELED" && !subscription.pendingPlan) {
    return { ok: false, message: "Please cancel your paid plan first, so you aren’t charged again." };
  }

  await destroySession();
  await prisma.magicLinkToken.deleteMany({ where: { email: viewer.email } });
  await prisma.user.delete({ where: { id: viewer.id } });
  await removeMedia("avatars", avatarKey(viewer.avatar));
  redirect("/?deleted=1");
}
