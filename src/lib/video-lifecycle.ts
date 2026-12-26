import type { Prisma, Video } from "@prisma/client";

import { prisma } from "./db";
import { accessRank, ACCESS_LABEL, type AccessLevel } from "./domain";
import { dispatchNow, publish } from "./events/outbox";
import type { DomainEvent } from "./events/types";

/**
 * The one place a video changes. Every screen and webhook goes through here, so
 * the rule for who is told about a change exists once.
 */

export type VideoChange = { video: Video; notified: number };

export async function changeVideo(
  videoId: string,
  change: (before: Video) => Prisma.VideoUncheckedUpdateInput,
  /** Tell followers about an edit to a video that is already published. */
  note?: string,
): Promise<VideoChange | null> {
  const outcome = await prisma.$transaction(async (tx) => {
    // Lock the row: two people pressing Publish must not both see a draft.
    await tx.$queryRaw`SELECT 1 FROM "Video" WHERE "id" = ${videoId} FOR UPDATE`;
    const before = await tx.video.findUnique({ where: { id: videoId } });
    if (!before) return null;

    const data = change(before);
    if (data.status === "PUBLISHED" && !before.publishedAt) data.publishedAt = new Date();
    const video = await tx.video.update({ where: { id: videoId }, data });

    const event = eventFor(before, video, note);
    return { video, eventId: event ? await publish(tx, event) : null };
  });
  if (!outcome) return null;

  const results = outcome.eventId ? await dispatchNow(outcome.eventId) : {};
  return { video: outcome.video, notified: results["in-app"] ?? 0 };
}

export function eventFor(
  before: Pick<Video, "status" | "access">,
  after: Pick<Video, "id" | "status" | "access">,
  note?: string,
): DomainEvent | null {
  if (after.status !== "PUBLISHED") return null;
  if (before.status !== "PUBLISHED") return { type: "VIDEO_PUBLISHED", videoId: after.id };

  const access = after.access as AccessLevel;
  const opened = accessRank(access) < accessRank(before.access as AccessLevel);
  const text =
    note?.trim() ||
    (opened ? `Now open to more members (${ACCESS_LABEL[access]})` : undefined);
  return text ? { type: "VIDEO_UPDATED", videoId: after.id, note: text } : null;
}

/** The file is ready: publish it, or leave a draft if staff asked for that. */
export function finishProcessing(
  videoId: string,
  data: Prisma.VideoUncheckedUpdateInput,
): Promise<VideoChange | null> {
  return changeVideo(videoId, (before) => ({
    ...data,
    mediaError: null,
    // Only a video still waiting is moved on; staff may have acted meanwhile.
    ...(before.status === "PROCESSING"
      ? { status: before.publishOnReady ? "PUBLISHED" : "DRAFT" }
      : {}),
  }));
}
