import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { access, mkdir, rename, rm } from "node:fs/promises";
import path from "node:path";

import { mediaPath } from "../src/lib/media/storage";

/**
 * Stand-in footage for the demo catalog: a slow breathing guide, clearly marked
 * as a demo, at each video's real length. It exists so playback, progress and
 * captions can be used before real sessions are filmed.
 */

const WIDTH = 640;
const HEIGHT = 360;
const FPS = 12;
const CYCLE = 10; // seconds: 4 in, 6 out

const COLOURS: Record<string, [number, number, number]> = {
  Balance: [42, 111, 176],
  Breathing: [63, 125, 92],
  "Joint health": [176, 98, 66],
  Safety: [146, 104, 24],
};

export type Footage = { mediaKey?: string; thumbnailUrl?: string };

export async function createFootage(
  slug: string,
  category: string,
  seconds: number,
): Promise<Footage> {
  const mediaKey = `${idFor(`video:${slug}`)}.mp4`;
  const poster = `${idFor(`poster:${slug}`)}.jpg`;
  const target = mediaPath("videos", mediaKey);
  const picture = mediaPath("images", poster);
  const result = { mediaKey, thumbnailUrl: `/api/images/${poster}` };
  if ((await exists(target)) && (await exists(picture))) return result;

  try {
    await mkdir(path.dirname(target), { recursive: true });
    await mkdir(path.dirname(picture), { recursive: true });
    const colour = COLOURS[category] ?? COLOURS.Balance;

    const raw = ["-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${WIDTH}x${HEIGHT}`];
    await ffmpeg([...raw, "-i", "pipe:0", "-frames:v", "1", "-q:v", "4", picture], [
      frame(4, colour),
    ]);

    // One breath is encoded, then repeated without re-encoding.
    const cycle = `${target}.cycle.mp4`;
    const frames = Array.from({ length: CYCLE * FPS }, (_, i) => frame(i / FPS, colour));
    const font = path.resolve("assets/fonts/DejaVuSans-Bold.ttf");
    const text = (value: string, extra: string) =>
      `drawtext=fontfile=${font}:text='${value}':fontcolor=white:x=(w-text_w)/2:${extra}`;
    await ffmpeg(
      [
        ...raw, "-r", String(FPS), "-i", "pipe:0",
        "-f", "lavfi", "-i",
        `aevalsrc=0.05*sin(2*PI*196*t)*(0.5-0.5*cos(2*PI*t/${CYCLE})):d=${CYCLE}`,
        "-vf",
        [
          text("Breathe in", "y=(h-text_h)/2:fontsize=26:enable='lt(t,4)'"),
          text("Breathe out", "y=(h-text_h)/2:fontsize=26:enable='gte(t,4)'"),
          text("Demo footage", "y=16:fontsize=14"),
        ].join(","),
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "30", "-g", String(FPS * 2),
        "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "48k", cycle,
      ],
      frames,
    );
    const partial = `${target}.part.mp4`;
    await ffmpeg([
      "-stream_loop", "-1", "-i", cycle, "-t", String(seconds),
      "-c", "copy", "-movflags", "+faststart", partial,
    ]);
    await rename(partial, target);
    await rm(cycle, { force: true });
    return result;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    console.warn(`  ffmpeg is not installed, so “${slug}” has no footage.`);
    return {};
  }
}

/** The same video always gets the same file name, so seeding again reuses it. */
function idFor(name: string): string {
  const hex = createHash("sha256").update(name).digest("hex");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20, 32)].join("-");
}

const exists = (file: string) => access(file).then(() => true, () => false);

/** A disc that grows for four seconds and shrinks for six. */
function frame(t: number, [r, g, b]: [number, number, number]): Buffer {
  const phase = t < 4 ? t / 4 : 1 - (t - 4) / 6;
  const size = (1 - Math.cos(Math.PI * phase)) / 2;
  const radius = 62 + size * 78;
  const pixels = Buffer.alloc(WIDTH * HEIGHT * 3);
  for (let y = 0; y < HEIGHT; y += 1) {
    const shade = 0.34 + 0.2 * (y / HEIGHT);
    for (let x = 0; x < WIDTH; x += 1) {
      const distance = Math.hypot(x - WIDTH / 2, y - HEIGHT / 2);
      const disc = clamp(radius - distance);
      const halo = clamp(1 - Math.abs(distance - radius - 14) / 3) * 0.35;
      const mix = Math.max(disc * 0.92, halo);
      const at = (y * WIDTH + x) * 3;
      pixels[at] = r * shade + (r - r * shade) * mix;
      pixels[at + 1] = g * shade + (g - g * shade) * mix;
      pixels[at + 2] = b * shade + (b - b * shade) * mix;
    }
  }
  return pixels;
}

const clamp = (value: number) => Math.max(0, Math.min(1, value));

function ffmpeg(args: string[], frames: Buffer[] = []): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", ["-y", "-v", "error", ...args], {
      stdio: ["pipe", "ignore", "pipe"],
    });
    let errors = "";
    child.stderr.on("data", (chunk) => (errors += chunk));
    child.on("error", reject);
    child.stdin.on("error", () => undefined); // Reported by the exit code.
    child.on("close", (code) =>
      code === 0 ? resolve() : reject(new Error(`ffmpeg failed: ${errors.trim()}`)),
    );
    child.stdin.end(Buffer.concat(frames));
  });
}
