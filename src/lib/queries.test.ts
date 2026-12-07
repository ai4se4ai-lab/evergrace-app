import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Viewer } from "./auth";
import { PLAYBACK_NOTICE_VERSIONS } from "./playback-gate";
import { getVideoDetail } from "./queries";

const { findVideo, findAcknowledgements } = vi.hoisted(() => ({
  findVideo: vi.fn(),
  findAcknowledgements: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("./db", () => ({
  prisma: {
    video: { findFirst: findVideo },
    progress: { findUnique: vi.fn().mockResolvedValue(null) },
    lessonCompletion: { findMany: vi.fn().mockResolvedValue([]) },
    savedVideo: { findMany: vi.fn().mockResolvedValue([]) },
    playbackAcknowledgement: { findMany: findAcknowledgements },
  },
}));

const video = {
  id: "video-id",
  slug: "standing-balance",
  title: "Standing Balance",
  summary: "",
  intensity: "MODERATE",
  stance: "FREE_STANDING",
  duration: 120,
  access: "PREMIUM",
  status: "PUBLISHED",
  thumbnailUrl: null,
  category: { name: "Balance" },
  master: null,
  level: null,
  transcriptLines: [],
  chapters: [],
  sourceUrl: "https://example.com/balance.mp4",
  muxPlaybackId: "playback-id",
};

const viewer: Viewer = {
  id: "member-id",
  email: "member@example.com",
  name: null,
  role: "MEMBER",
  plan: "PREMIUM",
  track: null,
  age: null,
  createdAt: new Date("2026-12-01"),
};

const { intensity, premium } = PLAYBACK_NOTICE_VERSIONS;
const playbackOptions = { enforcePlaybackNotices: true };

describe("getVideoDetail playback response", () => {
  beforeEach(() => {
    findVideo.mockResolvedValue(video);
    findAcknowledgements.mockReset().mockResolvedValue([]);
  });

  it("returns the tier lock before evaluating notices", async () => {
    await expect(
      getVideoDetail(video.slug, { ...viewer, plan: "MEMBER" }, playbackOptions),
    ).resolves.toMatchObject({
      locked: true,
      requiredNotices: [],
      sourceUrl: null,
      muxPlaybackId: null,
    });
    expect(findAcknowledgements).not.toHaveBeenCalled();
  });

  it("returns only outstanding notices and withholds both media fields", async () => {
    findAcknowledgements.mockResolvedValue([{ noticeVersion: intensity }]);

    await expect(getVideoDetail(video.slug, viewer, playbackOptions)).resolves.toMatchObject({
      id: video.id,
      locked: false,
      requiredNotices: [premium],
      sourceUrl: null,
      muxPlaybackId: null,
    });
    expect(findAcknowledgements).toHaveBeenCalledExactlyOnceWith({
      where: { memberId: viewer.id, videoId: video.id },
      select: { noticeVersion: true },
    });
  });

  it("releases the available media after both notices are acknowledged", async () => {
    findAcknowledgements.mockResolvedValue([{ noticeVersion: intensity }, { noticeVersion: premium }]);

    await expect(getVideoDetail(video.id, viewer, playbackOptions)).resolves.toMatchObject({
      locked: false,
      requiredNotices: [],
      sourceUrl: video.sourceUrl,
      muxPlaybackId: video.muxPlaybackId,
    });
  });

  it("shows the notice for a signed-out guest opening a moderate free video", async () => {
    findVideo.mockResolvedValueOnce({ ...video, access: "FREE" });
    await expect(getVideoDetail(video.id, null, playbackOptions)).resolves.toMatchObject({
      locked: false,
      requiredNotices: [intensity],
      sourceUrl: null,
      muxPlaybackId: null,
    });
    expect(findAcknowledgements).not.toHaveBeenCalled();
  });

  it("keeps normal playback for a gentle free video", async () => {
    findVideo.mockResolvedValueOnce({ ...video, access: "FREE", intensity: "GENTLE" });
    await expect(getVideoDetail(video.id, null, playbackOptions)).resolves.toMatchObject({
      locked: false,
      requiredNotices: [],
      sourceUrl: video.sourceUrl,
      muxPlaybackId: video.muxPlaybackId,
    });
  });

  it("preserves playback until the page enables the notice flow", async () => {
    await expect(getVideoDetail(video.id, viewer)).resolves.toMatchObject({
      locked: false,
      requiredNotices: [],
      sourceUrl: video.sourceUrl,
      muxPlaybackId: video.muxPlaybackId,
    });
    expect(findAcknowledgements).not.toHaveBeenCalled();
  });

  it("returns null for missing videos and unpublished videos hidden from the viewer", async () => {
    findVideo.mockResolvedValueOnce(null).mockResolvedValueOnce({ ...video, status: "DRAFT" });

    await expect(getVideoDetail(video.id, viewer, playbackOptions)).resolves.toBeNull();
    await expect(getVideoDetail(video.id, viewer, playbackOptions)).resolves.toBeNull();
    expect(findAcknowledgements).not.toHaveBeenCalled();
  });
});
