import { readFile } from "node:fs/promises";

import { isMediaKey, mediaPath } from "@/lib/media/storage";

const TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };

/** Uploaded pictures and video posters. Public, like the pages that show them. */
export async function GET(_request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  const type = TYPES[name.split(".").pop() ?? ""];
  if (!type || !isMediaKey(name)) return new Response("Not found", { status: 404 });
  try {
    return new Response(new Uint8Array(await readFile(mediaPath("images", name))), {
      headers: {
        "Content-Type": type,
        "X-Content-Type-Options": "nosniff",
        // Names are never reused, so the contents never change.
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
