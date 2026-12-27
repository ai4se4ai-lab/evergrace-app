import { readFile } from "node:fs/promises";

import { getViewer } from "@/lib/auth";
import { avatarKey } from "@/lib/avatars";
import { isMediaKey, mediaPath } from "@/lib/media/storage";

const TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };

/** A profile photo, for its owner and for staff. To anyone else it does not exist. */
export async function GET(_request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  const type = TYPES[name.split(".").pop() ?? ""];
  const viewer = await getViewer();
  const allowed = viewer?.role === "ADMIN" || avatarKey(viewer?.avatar ?? null) === name;
  if (!type || !isMediaKey(name) || !allowed) return new Response("Not found", { status: 404 });
  try {
    return new Response(new Uint8Array(await readFile(mediaPath("avatars", name))), {
      headers: {
        "Content-Type": type,
        "X-Content-Type-Options": "nosniff",
        // Kept by this browser only, and not for long: devices are shared.
        "Cache-Control": "private, max-age=600",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
