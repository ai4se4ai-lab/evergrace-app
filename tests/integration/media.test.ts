import { execFileSync } from "node:child_process";
import { createHmac, generateKeyPairSync, verify } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Before the app reads its environment.
vi.hoisted(() => {
  Object.assign(process.env, {
    MUX_TOKEN_ID: "id", MUX_TOKEN_SECRET: "secret", MUX_WEBHOOK_SECRET: "mux-secret",
  });
});

import { createVideo, retryProcessing } from "@/actions/admin";
import { deleteVideo } from "@/actions/admin-video";
import { PUT as putImage } from "@/app/api/admin/uploads/image/route";
import { PUT as putVideo } from "@/app/api/admin/uploads/video/route";
import { GET as getImage } from "@/app/api/images/[name]/route";
import { POST as muxWebhook } from "@/app/api/mux/webhook/route";
import { GET as streamVideo } from "@/app/api/videos/[videoId]/stream/route";
import { prisma } from "@/lib/db";
import { drainOutbox } from "@/lib/events/outbox";
import { createVideoProvider, muxToken, resolvePlayback, resolvePoster } from "@/lib/media";
import { FileTooLarge, mediaPath, newKey, saveStream } from "@/lib/media/storage";
import * as fx from "../setup/fixtures";

const hasFfmpeg = (() => {
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
    return true;
  } catch {
    // CI sets this so a missing install fails instead of skipping quietly.
    if (process.env.REQUIRE_FFMPEG) throw new Error("ffmpeg is required for these tests.");
    return false;
  }
})();

const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
const upload = (body: BodyInit, type: string, headers = {}) =>
  putVideo(
    fx.http("/api/admin/uploads/video", { method: "PUT", body, headers: { "content-type": type, ...headers } }),
  );

beforeEach(async () => {
  await fx.reset();
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

async function details() {
  return {
    title: "Morning stretch", categoryId: (await fx.category()).id, access: "FREE",
    intensity: "GENTLE", stance: "SEATED", durationMinutes: 5,
  };
}

describe("MED-1 uploading a video", () => {
  it("is for staff only", async () => {
    expect((await upload("x", "video/mp4")).status).toBe(403);
    await fx.signInAs(await fx.member({ plan: "PREMIUM" }));
    expect((await upload("x", "video/mp4")).status).toBe(403);
  });

  it("refuses other types and empty files", async () => {
    await fx.signInAs(await fx.staff());
    expect((await upload("x", "text/html")).status).toBe(415);
    expect((await upload("", "video/mp4", { "content-length": "0" })).status).toBe(400);
  });

  it("leaves nothing behind when a file is too large", async () => {
    const key = newKey("mp4");
    const body = new Blob([Buffer.alloc(2_000)]).stream();
    await expect(saveStream("videos", key, body, 1_000)).rejects.toThrow(FileTooLarge);
    expect(existsSync(mediaPath("videos", key))).toBe(false);
    expect(existsSync(`${mediaPath("videos", key)}.part`)).toBe(false);
  });

  it("never builds a path from an uploaded name", () => {
    for (const name of ["../../etc/passwd", "a/../b.mp4", "x.mp4", ""]) {
      expect(() => mediaPath("videos", name)).toThrow();
    }
  });

  it("does not accept a video whose upload never arrived", async () => {
    await fx.signInAs(await fx.staff());
    const base = await details();
    expect((await createVideo({ ...base, mediaKey: newKey("mp4") })).ok).toBe(false);
    expect((await createVideo({ ...base, mediaKey: "../../etc/passwd" })).ok).toBe(false);
    expect((await createVideo(base)).message).toContain("Choose a video file");
  });
});

describe.skipIf(!hasFfmpeg)("MED-2, MED-3 processing", () => {
  const make = (name: string, ...args: string[]) => {
    const file = path.join(tmpdir(), `evergrace-${process.pid}-${name}`);
    execFileSync("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "testsrc=d=3:s=320x180:r=10", ...args, file]);
    return readFileSync(file);
  };
  async function publish(bytes: Uint8Array<ArrayBuffer>, type: string, publishImmediately = true) {
    const { mediaKey } = await (await upload(bytes, type)).json();
    const { videoId } = await createVideo({ ...(await details()), mediaKey, publishImmediately });
    expect(await prisma.video.findUnique({ where: { id: videoId } })).toMatchObject({ status: "PROCESSING" });
    await drainOutbox({ slow: true });
    return prisma.video.findUniqueOrThrow({ where: { id: videoId } });
  }

  beforeEach(async () => fx.signInAs(await fx.staff()));

  it("measures the file, makes a poster, publishes and tells followers", async () => {
    const mp4 = make("ok.mp4", "-c:v", "libx264", "-pix_fmt", "yuv420p");
    const video = await publish(new Uint8Array(mp4), "video/mp4");
    expect(video).toMatchObject({ status: "PUBLISHED", duration: 3 });
    const poster = await getImage(new Request("http://x"), {
      params: Promise.resolve({ name: video.thumbnailUrl!.split("/").pop()! }),
    });
    expect(poster.headers.get("content-type")).toBe("image/jpeg");
    expect(await prisma.outboxEvent.count({ where: { type: "VIDEO_PUBLISHED" } })).toBe(1);
  });

  it("converts a format browsers cannot all play", async () => {
    const mov = make("old.mov", "-c:v", "mpeg4");
    const video = await publish(new Uint8Array(mov), "video/quicktime");
    expect(video).toMatchObject({ status: "PUBLISHED", mediaKey: expect.stringMatching(/\.mp4$/) });
  });

  it("leaves a draft when asked to", async () => {
    const mp4 = make("draft.mp4", "-c:v", "libx264", "-pix_fmt", "yuv420p");
    expect((await publish(new Uint8Array(mp4), "video/mp4", false)).status).toBe("DRAFT");
  });

  it("fails an unreadable file with a reason, and staff can retry it", async () => {
    const video = await publish(new Uint8Array(Buffer.from("not a video")), "video/mp4");
    expect(video).toMatchObject({ status: "FAILED", mediaError: "That file isn’t a video we can read." });

    writeFileSync(mediaPath("videos", video.mediaKey!), make("fixed.mp4", "-c:v", "libx264", "-pix_fmt", "yuv420p"));
    expect((await retryProcessing(video.id)).ok).toBe(true);
    await drainOutbox({ slow: true });
    expect(await prisma.video.findUnique({ where: { id: video.id } })).toMatchObject({ status: "PUBLISHED" });
    expect((await retryProcessing(video.id)).ok).toBe(false);
  });

  it("cannot be tricked into fetching another file or address", async () => {
    const playlist = "#EXTM3U\n#EXTINF:3,\nhttp://127.0.0.1:1/secret.ts\n#EXT-X-ENDLIST\n";
    expect((await publish(new Uint8Array(Buffer.from(playlist)), "video/mp4")).status).toBe("FAILED");
  });
});

describe("MED-4, ACC-4 streaming", () => {
  async function stored(data: Parameters<typeof fx.video>[0] = {}) {
    const mediaKey = newKey("mp4");
    await saveStream("videos", mediaKey, new Blob(["0123456789"]).stream(), 100);
    return fx.video({ mediaKey, ...data });
  }
  const get = (id: string, range?: string) =>
    streamVideo(fx.http(`/api/videos/${id}/stream`, { headers: range ? { range } : {} }), {
      params: Promise.resolve({ videoId: id }),
    });

  it("serves the whole file, a part, and refuses an impossible part", async () => {
    const { id } = await stored();
    const whole = await get(id);
    expect([whole.status, await whole.text()]).toEqual([200, "0123456789"]);
    const part = await get(id, "bytes=2-4");
    expect([part.status, await part.text()]).toEqual([206, "234"]);
    expect(part.headers.get("content-range")).toBe("bytes 2-4/10");
    expect((await get(id, "bytes=50-")).status).toBe(416);
  });

  it("checks the plan on every request", async () => {
    const [members, premium, early, draft] = [
      await stored({ access: "MEMBERS" }), await stored({ access: "PREMIUM" }),
      await stored({ access: "MEMBERS", earlyAccessUntil: new Date(Date.now() + 86_400_000) }),
      await stored({ status: "DRAFT" }),
    ];
    const statuses = () =>
      Promise.all([members, premium, early, draft].map(async (v) => (await get(v.id)).status));

    expect(await statuses()).toEqual([403, 403, 403, 404]);
    const person = await fx.member();
    await fx.signInAs(person);
    expect(await statuses()).toEqual([403, 403, 403, 404]);
    await prisma.user.update({ where: { id: person.id }, data: { plan: "MEMBER" } });
    expect(await statuses()).toEqual([200, 403, 403, 404]);
    await prisma.user.update({ where: { id: person.id }, data: { plan: "PREMIUM" } });
    expect(await statuses()).toEqual([200, 200, 200, 404]);
    await fx.signInAs(await fx.staff());
    expect(await statuses()).toEqual([200, 200, 200, 200]);
  });

  it("removes the file with the video", async () => {
    const clip = await stored();
    await fx.signInAs(await fx.staff());
    expect((await deleteVideo(clip.id)).ok).toBe(true);
    expect(existsSync(mediaPath("videos", clip.mediaKey!))).toBe(false);
  });
});

describe("MED-5 Mux", () => {
  const send = (event: object, secret = "mux-secret") => {
    const body = JSON.stringify(event);
    const t = Math.floor(Date.now() / 1000);
    const v1 = createHmac("sha256", secret).update(`${t}.${body}`).digest("hex");
    return muxWebhook(
      fx.http("/api/mux/webhook", { method: "POST", body, headers: { "mux-signature": `t=${t},v1=${v1}` } }),
    );
  };
  const waiting = (data = {}) => fx.video({ status: "PROCESSING", muxAssetId: "upload_1", ...data });
  const ready = {
    type: "video.asset.ready",
    data: { id: "asset_1", upload_id: "upload_1", duration: 61.4, playback_ids: [{ id: "play_1" }] },
  };

  it("requires a valid signature", async () => {
    const { id } = await waiting();
    expect((await send(ready, "wrong")).status).toBe(400);
    expect(await prisma.video.findUnique({ where: { id } })).toMatchObject({ status: "PROCESSING" });
  });

  it("publishes, or leaves a draft, when the asset is ready; repeats change nothing", async () => {
    const { id } = await waiting();
    await send(ready);
    expect(await prisma.video.findUnique({ where: { id } })).toMatchObject({
      status: "PUBLISHED", duration: 61, muxPlaybackId: "play_1", muxAssetId: "asset_1",
    });
    await prisma.video.update({ where: { id }, data: { status: "DRAFT" } });
    await send(ready);
    expect(await prisma.video.findUnique({ where: { id } })).toMatchObject({ status: "DRAFT" });

    await prisma.video.deleteMany();
    const draft = await waiting({ publishOnReady: false });
    await send(ready);
    expect(await prisma.video.findUnique({ where: { id: draft.id } })).toMatchObject({ status: "DRAFT" });
  });

  it("records why an asset failed", async () => {
    const { id } = await waiting();
    await send({ type: "video.asset.errored", data: { id: "asset_1", upload_id: "upload_1", errors: { messages: ["Bad file."] } } });
    expect(await prisma.video.findUnique({ where: { id } })).toMatchObject({ status: "FAILED", mediaError: "Bad file." });
  });

  it("signs playback and poster addresses with the Mux key", () => {
    const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const keys = {
      signingKeyId: "key_1",
      signingKey: Buffer.from(privateKey.export({ type: "pkcs1", format: "pem" })).toString("base64"),
    };
    const [head, body, signature] = muxToken("play_1", "v", keys, 0).split(".");
    expect(verify("RSA-SHA256", Buffer.from(`${head}.${body}`), publicKey, Buffer.from(signature, "base64url"))).toBe(true);
    expect(JSON.parse(Buffer.from(body, "base64url").toString())).toMatchObject({ sub: "play_1", aud: "v", exp: 21_600 });

    const video = { id: "1", mediaKey: null, sourceUrl: null, muxPlaybackId: "play_1", thumbnailUrl: null };
    expect(resolvePlayback(video, keys)?.url).toMatch(/^https:\/\/stream\.mux\.com\/play_1\.m3u8\?token=/);
    expect(resolvePoster(video, keys)).toContain("image.mux.com/play_1");
    expect(resolvePlayback(video, {})?.url).toBe("https://stream.mux.com/play_1.m3u8");
  });

  it("asks Mux for an upload address when configured, and takes the file itself otherwise", async () => {
    const fetched = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json({ data: { id: "upload_9", url: "https://upload.example" } }),
    );
    expect(await createVideoProvider().createUpload()).toEqual({
      mode: "mux", uploadUrl: "https://upload.example", uploadId: "upload_9",
    });
    fetched.mockRestore();
    const local = createVideoProvider({ tokenId: undefined, tokenSecret: undefined, webhookSecret: undefined, signingKeyId: undefined, signingKey: undefined });
    expect(await local.createUpload()).toEqual({ mode: "local", uploadUrl: "/api/admin/uploads/video" });
  });
});

describe("MED-6 pictures", () => {
  const send = (body: BodyInit) => putImage(fx.http("/api/admin/uploads/image", { method: "PUT", body }));
  const get = (name: string) => getImage(new Request("http://x"), { params: Promise.resolve({ name }) });

  it("stores a picture recognised by content and serves it back", async () => {
    await fx.signInAs(await fx.staff());
    const { url } = await (await send(new Uint8Array(PNG))).json();
    const response = await get(url.split("/").pop());
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(Buffer.from(await response.arrayBuffer())).toEqual(PNG);
  });

  it("refuses non-pictures, oversized files, members, and odd names", async () => {
    await fx.signInAs(await fx.staff());
    expect((await send("<svg onload=alert(1)>")).status).toBe(415);
    expect((await send(new Uint8Array(Buffer.concat([PNG, Buffer.alloc(5 * 1024 ** 2)])))).status).toBe(413);
    await fx.signInAs(await fx.member());
    expect((await send(new Uint8Array(PNG))).status).toBe(403);
    for (const name of ["../../../etc/passwd", "x.html", `${newKey("png")}`]) expect((await get(name)).status).toBe(404);
  });
});
