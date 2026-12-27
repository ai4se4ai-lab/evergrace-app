"use server";

import { revalidatePath } from "next/cache";

import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { muxGaps } from "@/lib/env";
import { videoNotice, type SetupNotice } from "@/lib/setup";
import { ACCESS_LABEL, slugify, STATUS_LABEL } from "@/lib/domain";
import { audit } from "@/lib/audit";
import { publish } from "@/lib/events/outbox";
import { createVideoProvider, type UploadTarget } from "@/lib/media";
import { isMediaKey, mediaSize } from "@/lib/media/storage";
import { changeVideo } from "@/lib/video-lifecycle";
import {
  levelReorderSchema,
  levelSchema,
  videoAccessSchema,
  videoStatusSchema,
  videoUploadSchema,
} from "@/lib/validation";

export type AdminResult = { ok: boolean; message?: string; setup?: SetupNotice };

/** Every action re-checks the admin role server-side (spec §5). */

/** Opening a published video to a lower tier tells its followers (NOT-2). */
export async function setVideoAccess(input: unknown): Promise<AdminResult> {
  const staff = await requireAdmin();
  const { videoId, access } = videoAccessSchema.parse(input);

  const result = await changeVideo(videoId, () => ({ access }));
  if (!result) return { ok: false, message: "Unknown video." };
  await audit(staff, "Changed access level", result.video.title, ACCESS_LABEL[access]);

  revalidatePath("/admin/videos");
  revalidatePath("/library");
  revalidatePath("/dashboard");
  const told = result.notified > 0 ? ` ${result.notified} member(s) notified.` : "";
  return { ok: true, message: `Access level updated to ${ACCESS_LABEL[access]}.${told}` };
}

/** A video entering PUBLISHED notifies everyone following its topics (NOT-1). */
export async function setVideoStatus(input: unknown): Promise<AdminResult> {
  const staff = await requireAdmin();
  const { videoId, status } = videoStatusSchema.parse(input);

  const result = await changeVideo(videoId, () => ({ status }));
  if (!result) return { ok: false, message: "Unknown video." };
  await audit(staff, "Changed status", result.video.title, STATUS_LABEL[status]);

  revalidatePath("/admin/videos");
  revalidatePath("/library");
  return {
    ok: true,
    message: result.notified > 0 ? `Published — ${result.notified} member(s) notified.` : undefined,
  };
}

/** Where the browser should send the file: Mux, or this app. */
export async function requestUploadTarget(): Promise<UploadTarget | { setup: SetupNotice }> {
  await requireAdmin();
  if (muxGaps().length > 0) return { setup: videoNotice() };
  return createVideoProvider().createUpload();
}

/** Early access lasts to the end of the chosen day. */
function endOfDay(day: string | undefined): Date | null {
  return day ? new Date(`${day}T23:59:59Z`) : null;
}

export async function createVideo(input: unknown): Promise<AdminResult & { videoId?: string }> {
  const staff = await requireAdmin();
  const parsed = videoUploadSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0].message };
  }
  const data = parsed.data;

  // Slugs must stay unique; append a short suffix on collision.
  let slug = slugify(data.title);
  if (await prisma.video.findUnique({ where: { slug } })) {
    slug = `${slug}-${Date.now().toString(36).slice(-4)}`;
  }

  const uploaded = Boolean(data.mediaKey || data.uploadId);
  if (!uploaded && !data.sourceUrl) {
    return { ok: false, message: "Choose a video file, or give a source URL." };
  }
  if (data.mediaKey && (!isMediaKey(data.mediaKey) || (await mediaSize("videos", data.mediaKey)) === null)) {
    return { ok: false, message: "The upload didn’t finish. Please choose the file again." };
  }

  const fields = {
    title: data.title,
    slug,
    summary: data.summary ?? "",
    categoryId: data.categoryId,
    masterId: data.masterId || null,
    levelId: data.levelId || null,
    access: data.access,
    intensity: data.intensity,
    stance: data.stance,
    duration: data.durationMinutes * 60,
    thumbnailUrl: data.thumbnailUrl || null,
    earlyAccessUntil: endOfDay(data.earlyAccessUntil),
    publishOnReady: data.publishImmediately,
    sourceUrl: uploaded ? null : data.sourceUrl || null,
    mediaKey: data.mediaKey ?? null,
    muxAssetId: data.uploadId ?? null,
  };
  await audit(staff, "Added a video", data.title);

  // A file has to be processed first; the event and the row are saved together.
  if (uploaded) {
    const video = await prisma.$transaction(async (tx) => {
      const row = await tx.video.create({ data: { ...fields, status: "PROCESSING" } });
      if (data.mediaKey) await publish(tx, { type: "VIDEO_UPLOADED", videoId: row.id });
      return row;
    });
    revalidatePath("/admin/videos");
    return {
      ok: true,
      videoId: video.id,
      message: data.publishImmediately
        ? "Uploaded. It will publish by itself when processing finishes."
        : "Uploaded. It will be saved as a draft when processing finishes.",
    };
  }

  // Nothing to process for a link to a file hosted elsewhere.
  const video = await prisma.video.create({ data: { ...fields, status: "DRAFT" } });
  const result = data.publishImmediately
    ? await changeVideo(video.id, () => ({ status: "PUBLISHED" }))
    : null;
  revalidatePath("/admin/videos");
  revalidatePath("/library");
  return {
    ok: true,
    videoId: video.id,
    message: result ? `Published — ${result.notified} member(s) notified.` : "Saved as a draft.",
  };
}

/** Tries a failed upload again, for example after ffmpeg was installed. */
export async function retryProcessing(videoId: string): Promise<AdminResult> {
  await requireAdmin();
  const queued = await prisma.$transaction(async (tx) => {
    const { count } = await tx.video.updateMany({
      where: { id: videoId, status: "FAILED", mediaKey: { not: null } },
      data: { status: "PROCESSING", mediaError: null },
    });
    if (count > 0) await publish(tx, { type: "VIDEO_UPLOADED", videoId });
    return count > 0;
  });
  revalidatePath("/admin/videos");
  return queued
    ? { ok: true, message: "Processing again." }
    : { ok: false, message: "There is no failed upload to retry." };
}

export async function saveLevel(input: unknown): Promise<AdminResult> {
  await requireAdmin();
  const parsed = levelSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const { id, name, description, videoIds } = parsed.data;

  // Together, so members never see a level half-emptied.
  await prisma.$transaction(async (tx) => {
    const level = id
      ? await tx.level.update({ where: { id }, data: { name, description } })
      : await tx.level.create({ data: { name, description, order: await tx.level.count() } });

    // A video is in one level at a time, so this also takes it out of any other.
    await tx.video.updateMany({
      where: { levelId: level.id, id: { notIn: videoIds } },
      data: { levelId: null, levelOrder: 0 },
    });
    for (const [levelOrder, videoId] of videoIds.entries()) {
      await tx.video.update({ where: { id: videoId }, data: { levelId: level.id, levelOrder } });
    }
  });

  revalidatePath("/admin/videos/levels");
  revalidatePath("/dashboard");
  return { ok: true };
}

export async function deleteLevel(levelId: string): Promise<AdminResult> {
  await requireAdmin();

  await prisma.video.updateMany({ where: { levelId }, data: { levelId: null } });
  await prisma.level.delete({ where: { id: levelId } });

  // Close the gap in `order` so the LVL badges stay 0..n-1.
  // One transaction: a partly applied reorder would leave `order` inconsistent.
  const remaining = await prisma.level.findMany({ orderBy: { order: "asc" } });
  await prisma.$transaction(
    remaining.map((level, index) =>
      prisma.level.update({ where: { id: level.id }, data: { order: index } }),
    ),
  );

  revalidatePath("/admin/videos/levels");
  return { ok: true };
}

export async function reorderLevels(input: unknown): Promise<AdminResult> {
  await requireAdmin();
  const { orderedIds } = levelReorderSchema.parse(input);

  await prisma.$transaction(
    orderedIds.map((id, index) => prisma.level.update({ where: { id }, data: { order: index } })),
  );

  revalidatePath("/admin/videos/levels");
  return { ok: true };
}
