import "server-only";

import { prisma } from "./db";
import {
  categoryReason,
  levelReason,
  masterReason,
  SAFETY_NOTICE_REASON,
  shouldNotifySavedMembers,
} from "./domain";
import type { FlagChange } from "./safety-flag-events";

/**
 * Publish fan-out — spec §6.8.
 *
 * Called whenever a video transitions into PUBLISHED (admin action or the
 * asset-ready webhook). For every Follow that matches the video's category,
 * master, or level, insert one Notification with the prototype's exact reason
 * copy. A member who follows two matching axes gets one notification, with the
 * most specific reason.
 *
 * In the spec's target architecture this runs as an Inngest job. Here it runs
 * inline inside the publishing transaction's aftermath — correct, and at MVP
 * roster size (hundreds of members) fast enough. `fanOutNewVideo` is the seam
 * to move into a queue: see docs/ARCHITECTURE.md.
 */
export async function fanOutNewVideo(videoId: string): Promise<number> {
  const video = await prisma.video.findUnique({
    where: { id: videoId },
    include: { category: true, master: true, level: true },
  });
  if (!video || video.status !== "PUBLISHED") return 0;

  const follows = await prisma.follow.findMany({
    where: {
      OR: [
        { categoryId: video.categoryId },
        ...(video.masterId ? [{ masterId: video.masterId }] : []),
        ...(video.levelId ? [{ levelId: video.levelId }] : []),
      ],
    },
  });

  // One notification per member; prefer the most specific reason.
  const reasonByUser = new Map<string, string>();
  for (const follow of follows) {
    const reason =
      follow.masterId && video.master
        ? masterReason(video.master.name)
        : follow.levelId && video.level
          ? levelReason(video.level.name)
          : categoryReason(video.category.name);

    const existing = reasonByUser.get(follow.userId);
    if (!existing || reasonPriority(reason) > reasonPriority(existing)) {
      reasonByUser.set(follow.userId, reason);
    }
  }

  if (reasonByUser.size === 0) return 0;

  // Skip members who already have a notification for this video, so a
  // re-publish (draft → published → draft → published) does not duplicate.
  const already = await prisma.notification.findMany({
    where: { videoId, userId: { in: [...reasonByUser.keys()] } },
    select: { userId: true },
  });
  for (const row of already) reasonByUser.delete(row.userId);
  if (reasonByUser.size === 0) return 0;

  await prisma.notification.createMany({
    data: [...reasonByUser.entries()].map(([userId, reason]) => ({ userId, videoId, reason })),
  });
  return reasonByUser.size;
}

/**
 * Safety flag observer (MemberNotifier in the Mini-Project 2 design).
 *
 * When a flag becomes HIGH from a lower level, every member who saved the video
 * gets one notification. A member can have up to three SavedVideo rows for one
 * video (subscribed, liked, favorite), so user ids are collected in a Set.
 *
 * Unlike fanOutNewVideo, this does not skip members who already have a
 * notification for the video. A "New in Balance" notice must not hide a later
 * safety notice.
 */
export async function notifySavedMembersOfHighRisk(change: FlagChange): Promise<void> {
  if (!shouldNotifySavedMembers(change.previousLevel, change.newLevel)) return;

  const saved = await prisma.savedVideo.findMany({
    where: { videoId: change.videoId },
    select: { userId: true },
  });
  const userIds = new Set(saved.map((row) => row.userId));
  if (userIds.size === 0) return;

  await prisma.notification.createMany({
    data: [...userIds].map((userId) => ({
      userId,
      videoId: change.videoId,
      reason: SAFETY_NOTICE_REASON,
    })),
  });
}

function reasonPriority(reason: string): number {
  if (reason.startsWith("New from Master")) return 2;
  if (reason.startsWith("New in Level")) return 1;
  return 0;
}
