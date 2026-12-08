import { beforeEach, describe, expect, it, vi } from "vitest";

import { PLAYBACK_NOTICE_VERSIONS } from "@/lib/playback-gate";

import { acknowledgePlaybackNotices } from "./playback";

const { getViewer, findVideo, recordNotices, revalidatePath } = vi.hoisted(() => ({
  getViewer: vi.fn(),
  findVideo: vi.fn(),
  recordNotices: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("@/lib/auth", () => ({ getViewer }));
vi.mock("@/lib/db", () => ({
  prisma: {
    video: { findUnique: findVideo },
    playbackAcknowledgement: { createMany: recordNotices },
  },
}));

const video = {
  id: "video-id",
  slug: "standing-balance",
  access: "PREMIUM",
  intensity: "MODERATE",
  status: "PUBLISHED",
};
const { intensity, premium } = PLAYBACK_NOTICE_VERSIONS;
const input = { videoId: video.id, noticeVersions: [intensity, premium] };

describe("acknowledgePlaybackNotices", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getViewer.mockResolvedValue({ id: "signed-in-member", role: "MEMBER", plan: "PREMIUM" });
    findVideo.mockResolvedValue(video);
  });

  it("records the versions for the signed-in member and refreshes the video", async () => {
    await expect(
      acknowledgePlaybackNotices({ ...input, memberId: "supplied-by-client" }),
    ).resolves.toEqual({ ok: true });
    expect(recordNotices).toHaveBeenCalledExactlyOnceWith({
      data: [
        { memberId: "signed-in-member", videoId: video.id, noticeVersion: intensity },
        { memberId: "signed-in-member", videoId: video.id, noticeVersion: premium },
      ],
      skipDuplicates: true,
    });
    expect(revalidatePath).toHaveBeenCalledWith(`/library/${video.slug}`);
  });

  it("rejects signed-out and malformed submissions before querying the video", async () => {
    getViewer.mockResolvedValueOnce(null);
    await expect(acknowledgePlaybackNotices(input)).resolves.toMatchObject({ ok: false });
    await expect(acknowledgePlaybackNotices({ videoId: video.id })).resolves.toMatchObject({ ok: false });
    expect(findVideo).not.toHaveBeenCalled();
    expect(recordNotices).not.toHaveBeenCalled();
  });

  it("rejects stale versions and videos the viewer cannot access", async () => {
    await expect(
      acknowledgePlaybackNotices({ ...input, noticeVersions: ["intensity-v0", premium] }),
    ).resolves.toMatchObject({ ok: false });
    getViewer.mockResolvedValueOnce({ id: "signed-in-member", role: "MEMBER", plan: "MEMBER" });
    await expect(acknowledgePlaybackNotices(input)).resolves.toMatchObject({ ok: false });
    expect(recordNotices).not.toHaveBeenCalled();
  });
});
