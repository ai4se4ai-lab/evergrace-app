import { mkdir } from "node:fs/promises";
import path from "node:path";

import { prisma } from "../db";
import { finishProcessing } from "../video-lifecycle";
import { FfmpegMissing, makePoster, probe, toWebVideo, UnreadableMedia } from "./ffmpeg";
import { mediaPath, newKey, removeMedia } from "./storage";

/**
 * Local counterpart of Mux's pipeline: check the file, make it playable, take a
 * poster, then publish or leave a draft. Safe to run again after a crash.
 */
export async function processUploadedVideo(videoId: string): Promise<void> {
  const video = await prisma.video.findUnique({ where: { id: videoId } });
  if (!video?.mediaKey || video.status !== "PROCESSING") return;

  const source = mediaPath("videos", video.mediaKey);
  try {
    const info = await probe(source);

    let mediaKey = video.mediaKey;
    if (!info.webReady) {
      mediaKey = newKey("mp4");
      await toWebVideo(source, mediaPath("videos", mediaKey));
    }

    let thumbnailUrl = video.thumbnailUrl;
    if (!thumbnailUrl) {
      const poster = newKey("jpg");
      const target = mediaPath("images", poster);
      // The first picture on a new site: ffmpeg does not create folders.
      await mkdir(path.dirname(target), { recursive: true });
      await makePoster(source, target, Math.min(3, info.durationSeconds / 2));
      thumbnailUrl = `/api/images/${poster}`;
    }

    await finishProcessing(videoId, { mediaKey, thumbnailUrl, duration: info.durationSeconds });
    if (mediaKey !== video.mediaKey) await removeMedia("videos", video.mediaKey);
  } catch (error) {
    if (error instanceof UnreadableMedia) {
      // Retrying cannot help: tell staff why.
      await prisma.video.update({
        where: { id: videoId },
        data: { status: "FAILED", mediaError: error.message },
      });
      return;
    }
    if (error instanceof FfmpegMissing) {
      // A development machine without ffmpeg: trust the file and typed length.
      console.warn("[media] ffmpeg not found; publishing the upload unchecked.");
      await finishProcessing(videoId, {});
      return;
    }
    throw error;
  }
}
