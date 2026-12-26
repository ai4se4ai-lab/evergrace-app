import { NextResponse, type NextRequest } from "next/server";

import { getViewer } from "@/lib/auth";
import { imageExtension, newKey, saveStream } from "@/lib/media/storage";

const MAX_BYTES = 5 * 1024 ** 2;

/** Receives a picture as the raw request body. Recognised by content, not name. */
export async function PUT(request: NextRequest) {
  const viewer = await getViewer();
  if (viewer?.role !== "ADMIN") return NextResponse.json({ error: "Staff only." }, { status: 403 });
  if (Number(request.headers.get("content-length")) > MAX_BYTES) {
    return NextResponse.json({ error: "Pictures can be up to 5 MB." }, { status: 413 });
  }

  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length > MAX_BYTES) {
    return NextResponse.json({ error: "Pictures can be up to 5 MB." }, { status: 413 });
  }
  const extension = imageExtension(bytes);
  if (!extension) {
    return NextResponse.json({ error: "Choose a PNG, JPEG or WebP picture." }, { status: 415 });
  }
  const key = newKey(extension);
  await saveStream("images", key, new Blob([bytes]).stream(), MAX_BYTES);
  return NextResponse.json({ url: `/api/images/${key}` });
}
