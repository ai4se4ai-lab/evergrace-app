import { NextResponse, type NextRequest } from "next/server";

import { getViewer } from "@/lib/auth";
import { FileTooLarge, newKey, saveStream } from "@/lib/media/storage";

const MAX_BYTES = 2 * 1024 ** 3;
const EXTENSIONS: Record<string, string> = {
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/webm": "webm",
};

/**
 * Receives a video as the raw request body. The type is only the browser's
 * claim; the file itself is checked during processing.
 */
export async function PUT(request: NextRequest) {
  const viewer = await getViewer();
  if (viewer?.role !== "ADMIN") return NextResponse.json({ error: "Staff only." }, { status: 403 });

  const extension = EXTENSIONS[request.headers.get("content-type") ?? ""];
  if (!extension) {
    return NextResponse.json({ error: "Choose an MP4, MOV or WebM video." }, { status: 415 });
  }
  if (!request.body || Number(request.headers.get("content-length") ?? 1) === 0) {
    return NextResponse.json({ error: "That file is empty." }, { status: 400 });
  }
  const tooLarge = () =>
    NextResponse.json({ error: "Videos can be up to 2 GB." }, { status: 413 });
  if (Number(request.headers.get("content-length")) > MAX_BYTES) return tooLarge();

  const mediaKey = newKey(extension);
  try {
    await saveStream("videos", mediaKey, request.body, MAX_BYTES);
  } catch (error) {
    if (error instanceof FileTooLarge) return tooLarge();
    console.error("[uploads] video failed:", error);
    return NextResponse.json({ error: "The upload was interrupted." }, { status: 500 });
  }
  return NextResponse.json({ mediaKey });
}
