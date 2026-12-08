"use server";

import { revalidatePath } from "next/cache";

import { getViewer } from "@/lib/auth";
import { prisma } from "@/lib/db";
import type { AccessLevel, Intensity } from "@/lib/domain";
import { validatePlaybackAcknowledgements } from "@/lib/playback-gate";
import { playbackAcknowledgementSchema } from "@/lib/validation";

import type { ActionResult } from "./member";

export async function acknowledgePlaybackNotices(input: unknown): Promise<ActionResult> {
  const viewer = await getViewer();
  if (!viewer) return { ok: false, message: "Sign in to acknowledge the playback notices." };

  const parsed = playbackAcknowledgementSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "This acknowledgement request is incomplete." };

  const { videoId, noticeVersions } = parsed.data;
  const video = await prisma.video.findUnique({
    where: { id: videoId },
    select: { id: true, slug: true, access: true, intensity: true, status: true },
  });
  if (!video || (video.status !== "PUBLISHED" && viewer.role !== "ADMIN")) {
    return { ok: false, message: "This video is unavailable." };
  }

  const acceptedVersions = validatePlaybackAcknowledgements(
    { access: video.access as AccessLevel, intensity: video.intensity as Intensity },
    viewer,
    noticeVersions,
  );
  if (!acceptedVersions) {
    return { ok: false, message: "These notices can’t be acknowledged. Refresh the video and try again." };
  }

  await prisma.playbackAcknowledgement.createMany({
    data: acceptedVersions.map((noticeVersion) => ({ memberId: viewer.id, videoId, noticeVersion })),
    skipDuplicates: true,
  });

  revalidatePath(`/library/${video.slug}`);
  if (video.slug !== video.id) revalidatePath(`/library/${video.id}`);
  return { ok: true };
}
