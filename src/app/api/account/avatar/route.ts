import { NextResponse, type NextRequest } from "next/server";

import { getViewer } from "@/lib/auth";
import { AVATAR_ROUTE, avatarKey } from "@/lib/avatars";
import { prisma } from "@/lib/db";
import { imageExtension, newKey, removeMedia, saveStream } from "@/lib/media/storage";
import { withinLimit } from "@/lib/rate-limit";

// The page sends a small square; this leaves room without letting anyone fill the disk.
const MAX_BYTES = 1024 ** 2;

/** Saves a profile photo, sent as the raw request body, and removes the last one. */
export async function PUT(request: NextRequest) {
  const viewer = await getViewer();
  const refuse = (error: string, status: number) => NextResponse.json({ error }, { status });
  if (!viewer) return refuse("Please sign in again.", 401);
  if (Number(request.headers.get("content-length")) > MAX_BYTES) return refuse("That picture is too large.", 413);
  if (!(await withinLimit(`avatar:${viewer.id}`, 20, 3600))) {
    return refuse("That’s a lot of pictures. Please try again in an hour.", 429);
  }

  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length > MAX_BYTES) return refuse("That picture is too large.", 413);
  const extension = imageExtension(bytes);
  if (!extension) return refuse("Choose a PNG, JPEG or WebP picture.", 415);

  const key = newKey(extension);
  await saveStream("avatars", key, new Blob([bytes]).stream(), MAX_BYTES);
  // From the database, because another tab may have changed it since.
  const before = await prisma.user.findUniqueOrThrow({ where: { id: viewer.id }, select: { avatar: true } });
  await prisma.user.update({ where: { id: viewer.id }, data: { avatar: `${AVATAR_ROUTE}${key}` } });
  await removeMedia("avatars", avatarKey(before.avatar));
  return NextResponse.json({ url: `${AVATAR_ROUTE}${key}` });
}
