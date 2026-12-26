import { createSign } from "node:crypto";

import { env, muxConfigured } from "../env";

export { muxConfigured };

export type UploadTarget = { mode: "mux" | "local"; uploadUrl: string; uploadId?: string };

/** Where new files go. Playback is decided per video, by where its file is. */
export interface VideoProvider {
  readonly name: "mux" | "local";
  createUpload(): Promise<UploadTarget>;
}

class LocalVideo implements VideoProvider {
  readonly name = "local";
  async createUpload(): Promise<UploadTarget> {
    // The app itself receives the file and answers with its id.
    return { mode: "local", uploadUrl: "/api/admin/uploads/video" };
  }
}

class MuxVideo implements VideoProvider {
  readonly name = "mux";
  constructor(private readonly config: typeof env.mux) {}

  async createUpload(): Promise<UploadTarget> {
    const auth = Buffer.from(`${this.config.tokenId}:${this.config.tokenSecret}`).toString("base64");
    const response = await fetch("https://api.mux.com/video/v1/uploads", {
      method: "POST",
      headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        cors_origin: env.appUrl,
        // Without a signing key we could not play a signed asset back.
        new_asset_settings: { playback_policy: [this.config.signingKeyId ? "signed" : "public"] },
      }),
    });
    if (!response.ok) throw new Error(`Mux upload creation failed (${response.status}).`);
    const { data } = (await response.json()) as { data: { id: string; url: string } };
    return { mode: "mux", uploadUrl: data.url, uploadId: data.id };
  }
}

export function createVideoProvider(config: typeof env.mux = env.mux): VideoProvider {
  return config.tokenId && config.tokenSecret ? new MuxVideo(config) : new LocalVideo();
}

type MuxKeys = { signingKeyId?: string; signingKey?: string };
const PLAYBACK_HOURS = 6;

/** Signs a Mux URL. `v` is for video, `t` for thumbnails. */
export function muxToken(playbackId: string, audience: "v" | "t", keys: MuxKeys, now = Date.now()): string {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const head = encode({ alg: "RS256", typ: "JWT", kid: keys.signingKeyId });
  const body = encode({
    sub: playbackId,
    aud: audience,
    exp: Math.floor(now / 1000) + PLAYBACK_HOURS * 3600,
    kid: keys.signingKeyId,
  });
  const signature = createSign("RSA-SHA256")
    .update(`${head}.${body}`)
    .sign(Buffer.from(keys.signingKey!, "base64").toString("utf8"), "base64url");
  return `${head}.${body}.${signature}`;
}

function muxQuery(playbackId: string, audience: "v" | "t", keys: MuxKeys): string {
  return keys.signingKeyId && keys.signingKey ? `?token=${muxToken(playbackId, audience, keys)}` : "";
}

export type Playback = { kind: "file" | "hls"; url: string };
type MediaFields = {
  id: string;
  mediaKey: string | null;
  muxPlaybackId: string | null;
  sourceUrl: string | null;
};

/** Callers must have checked access first (ACC-4). */
export function resolvePlayback(video: MediaFields, keys: MuxKeys = env.mux): Playback | null {
  if (video.muxPlaybackId) {
    const query = muxQuery(video.muxPlaybackId, "v", keys);
    return { kind: "hls", url: `https://stream.mux.com/${video.muxPlaybackId}.m3u8${query}` };
  }
  if (video.mediaKey) return { kind: "file", url: `/api/videos/${video.id}/stream` };
  if (video.sourceUrl) return { kind: "file", url: video.sourceUrl };
  return null;
}

export function resolvePoster(
  video: { thumbnailUrl: string | null; muxPlaybackId: string | null },
  keys: MuxKeys = env.mux,
): string | null {
  if (video.thumbnailUrl) return video.thumbnailUrl;
  if (!video.muxPlaybackId) return null;
  return `https://image.mux.com/${video.muxPlaybackId}/thumbnail.jpg${muxQuery(video.muxPlaybackId, "t", keys)}`;
}
