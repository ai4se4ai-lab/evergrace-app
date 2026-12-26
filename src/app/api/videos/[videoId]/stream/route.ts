import { createReadStream } from "node:fs";
import { ReadableStream } from "node:stream/web";
import { type NextRequest } from "next/server";

import { getViewer } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { parseRange } from "@/lib/media/range";
import { mediaPath, mediaSize } from "@/lib/media/storage";
import { lockFor } from "@/lib/queries";

const TYPES: Record<string, string> = { mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime" };

/**
 * Serves an uploaded video. Access is checked on every request, so a copied
 * link stops working for anyone whose plan does not include the video (ACC-4).
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ videoId: string }> }) {
  const { videoId } = await params;
  const [viewer, video] = await Promise.all([
    getViewer(),
    prisma.video.findUnique({ where: { id: videoId } }),
  ]);
  if (!video?.mediaKey || (video.status !== "PUBLISHED" && viewer?.role !== "ADMIN")) {
    return new Response("Not found", { status: 404 });
  }
  if (lockFor(video, viewer)) return new Response("Forbidden", { status: 403 });

  const size = await mediaSize("videos", video.mediaKey);
  if (size === null) return new Response("Not found", { status: 404 });

  const range = parseRange(request.headers.get("range"), size);
  if (range === "unsatisfiable") {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  }
  const { start, end } = range ?? { start: 0, end: size - 1 };
  const file = createReadStream(mediaPath("videos", video.mediaKey), { start, end });
  // Closes the file itself when the browser leaves part-way. Readable.toWeb with
  // an abort listener can close the response twice, which nothing would catch.
  return new Response(ReadableStream.from(file) as BodyInit, {
    status: range ? 206 : 200,
    headers: {
      "Content-Type": TYPES[video.mediaKey.split(".").pop()!] ?? "application/octet-stream",
      "Content-Length": String(end - start + 1),
      "Accept-Ranges": "bytes",
      // Per member, so shared caches must not keep it.
      "Cache-Control": "private, no-store",
      ...(range ? { "Content-Range": `bytes ${start}-${end}/${size}` } : {}),
    },
  });
}
