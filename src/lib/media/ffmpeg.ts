import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

export type Probe = {
  durationSeconds: number;
  /** H.264 video with AAC, MP3 or no audio, in MP4: plays in every browser. */
  webReady: boolean;
};

export class UnreadableMedia extends Error {}
export class FfmpegMissing extends Error {}

function isMissing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException).code === "ENOENT";
}

// Uploads are untrusted: a crafted playlist must not make ffmpeg fetch URLs.
const LOCAL_ONLY = ["-protocol_whitelist", "file"];

export async function probe(file: string): Promise<Probe> {
  let stdout: string;
  try {
    ({ stdout } = await run("ffprobe", [
      "-v", "error", ...LOCAL_ONLY, "-of", "json",
      "-show_entries", "format=duration,format_name:stream=codec_type,codec_name,pix_fmt",
      file,
    ]));
  } catch (error) {
    if (isMissing(error)) throw new FfmpegMissing("ffprobe is not installed.");
    throw new UnreadableMedia("That file isn’t a video we can read.");
  }

  const { format, streams = [] } = JSON.parse(stdout) as {
    format?: { duration?: string; format_name?: string };
    streams?: { codec_type: string; codec_name: string; pix_fmt?: string }[];
  };
  const video = streams.find((s) => s.codec_type === "video");
  const audio = streams.find((s) => s.codec_type === "audio");
  const durationSeconds = Math.round(Number(format?.duration));
  if (!video || !Number.isFinite(durationSeconds) || durationSeconds < 1) {
    throw new UnreadableMedia("That file has no playable video in it.");
  }
  return {
    durationSeconds,
    webReady:
      video.codec_name === "h264" &&
      video.pix_fmt === "yuv420p" &&
      (!audio || ["aac", "mp3"].includes(audio.codec_name)) &&
      Boolean(format?.format_name?.includes("mp4")),
  };
}

export async function makePoster(file: string, target: string, atSecond: number): Promise<void> {
  await run("ffmpeg", [
    "-y", "-v", "error", ...LOCAL_ONLY, "-ss", String(atSecond), "-i", file,
    "-frames:v", "1", "-vf", "scale=960:-2", "-q:v", "4", target,
  ]);
}

export async function toWebVideo(file: string, target: string): Promise<void> {
  await run(
    "ffmpeg",
    [
      "-y", "-v", "error", ...LOCAL_ONLY, "-i", file,
      "-map", "0:v:0", "-map", "0:a:0?",
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p",
      "-vf", "scale='min(1920,iw)':-2", "-c:a", "aac", "-b:a", "128k",
      "-movflags", "+faststart", target,
    ],
    { maxBuffer: 16 * 1024 * 1024 },
  );
}
