import { NextResponse, type NextRequest } from "next/server";

import { prisma } from "@/lib/db";
import { env, muxConfigured } from "@/lib/env";
import { verifyWebhook } from "@/lib/secrets";
import { finishProcessing } from "@/lib/video-lifecycle";

type MuxEvent = {
  type: string;
  data: {
    id?: string;
    upload_id?: string;
    duration?: number;
    playback_ids?: { id: string }[];
    errors?: { messages?: string[] };
  };
};

/**
 * Mux finished (or failed) a file (spec §6.10). Safe to repeat: a video that is
 * no longer waiting keeps whatever status staff gave it.
 */
export async function POST(request: NextRequest) {
  if (!muxConfigured() || !env.mux.webhookSecret) {
    return NextResponse.json({ error: "Mux is not configured." }, { status: 503 });
  }
  const raw = await request.text();
  if (!verifyWebhook(raw, request.headers.get("mux-signature"), env.mux.webhookSecret)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  const { type, data } = JSON.parse(raw) as MuxEvent;
  if (!data.upload_id) return NextResponse.json({ received: true });
  // Holds the upload id until the asset exists, then the asset id.
  const video = await prisma.video.findFirst({
    where: { muxAssetId: { in: [data.upload_id, ...(data.id ? [data.id] : [])] } },
  });
  if (!video) return NextResponse.json({ received: true });

  if (type === "video.asset.errored") {
    await prisma.video.updateMany({
      where: { id: video.id, status: "PROCESSING" },
      data: { status: "FAILED", mediaError: data.errors?.messages?.join(" ") || "Mux could not process it." },
    });
  } else if (type === "video.asset.ready") {
    const result = await finishProcessing(video.id, {
      muxAssetId: data.id ?? video.muxAssetId,
      muxPlaybackId: data.playback_ids?.[0]?.id ?? null,
      ...(data.duration ? { duration: Math.max(1, Math.round(data.duration)) } : {}),
    });
    return NextResponse.json({ received: true, notified: result?.notified ?? 0 });
  }
  return NextResponse.json({ received: true });
}
