import { type NextRequest } from "next/server";

import { getViewer } from "@/lib/auth";
import { onMemberUpdate } from "@/lib/realtime";

export const dynamic = "force-dynamic";

const KEEPALIVE_MS = 25_000;

/**
 * Server-sent events: tells the bell to fetch when something new arrives. It
 * carries no content, so it needs no gating of its own beyond the session.
 */
export async function GET(request: NextRequest) {
  const viewer = await getViewer();
  if (!viewer) return new Response(null, { status: 401 });

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let open = true;
      const send = (text: string) => {
        if (open) controller.enqueue(encoder.encode(text));
      };
      const stop = onMemberUpdate(viewer.id, () => send("event: update\ndata: {}\n\n"));
      // Proxies drop connections that stay silent.
      const keepalive = setInterval(() => send(": keepalive\n\n"), KEEPALIVE_MS);
      send("retry: 5000\n\n");

      request.signal.addEventListener("abort", () => {
        open = false;
        clearInterval(keepalive);
        stop();
        try {
          controller.close();
        } catch {
          // Already closed by the browser going away.
        }
      });
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
