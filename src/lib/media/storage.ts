import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as WebStream } from "node:stream/web";

import { env } from "../env";

export type Bucket = "videos" | "images" | "avatars";

// Names are generated here, never taken from the uploader.
const KEY = /^[a-f0-9-]{36}\.[a-z0-9]{2,5}$/;

export class FileTooLarge extends Error {}

export function newKey(extension: string): string {
  return `${randomUUID()}.${extension}`;
}

export function mediaPath(bucket: Bucket, key: string): string {
  if (!KEY.test(key)) throw new Error("Invalid media key.");
  return path.resolve(/* turbopackIgnore: true */ env.mediaRoot, bucket, key);
}

export function isMediaKey(key: string): boolean {
  return KEY.test(key);
}

/**
 * Streams an upload to disk without holding it in memory. It is written under a
 * temporary name and renamed when complete, so a dropped connection never
 * leaves something that looks like a finished file.
 */
export async function saveStream(
  bucket: Bucket,
  key: string,
  body: WebStream | ReadableStream<Uint8Array>,
  maxBytes: number,
): Promise<void> {
  const target = mediaPath(bucket, key);
  const partial = `${target}.part`;
  await mkdir(path.dirname(target), { recursive: true });

  let received = 0;
  const limit = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      received += chunk.length;
      done(received > maxBytes ? new FileTooLarge() : null, chunk);
    },
  });
  try {
    await pipeline(Readable.fromWeb(body as WebStream), limit, createWriteStream(partial));
    await rename(partial, target);
  } catch (error) {
    await rm(partial, { force: true });
    throw error;
  }
}

export async function removeMedia(bucket: Bucket, key: string | null): Promise<void> {
  if (key && isMediaKey(key)) await rm(mediaPath(bucket, key), { force: true });
}

export async function mediaSize(bucket: Bucket, key: string): Promise<number | null> {
  try {
    return (await stat(mediaPath(bucket, key))).size;
  } catch {
    return null;
  }
}

/** The picture formats we accept, recognised by content rather than by name. */
export function imageExtension(head: Uint8Array): "png" | "jpg" | "webp" | null {
  const hex = Buffer.from(head.subarray(0, 12)).toString("hex");
  if (hex.startsWith("89504e470d0a1a0a")) return "png";
  if (hex.startsWith("ffd8ff")) return "jpg";
  if (hex.startsWith("52494646") && hex.slice(16, 24) === "57454250") return "webp";
  return null;
}
