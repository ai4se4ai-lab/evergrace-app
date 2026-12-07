import { canView, type AccessLevel, type Intensity, type Plan, type Role } from "./domain";

export type NoticeVersion = string;

export const PLAYBACK_NOTICE_VERSIONS = {
  intensity: "intensity-v1",
  premium: "premium-v1",
} as const;

type PlaybackVideo = { access: AccessLevel; intensity: Intensity };
type PlaybackViewer = { plan: Plan; role?: Role };

export interface PlaybackGate {
  canPlay(): boolean;
  getRequiredNotices(): NoticeVersion[];
}

export class BasicPlaybackGate implements PlaybackGate {
  constructor(
    private readonly video: PlaybackVideo,
    private readonly viewer: PlaybackViewer | null,
  ) {}

  canPlay(): boolean {
    return canView(this.video, this.viewer);
  }

  getRequiredNotices(): NoticeVersion[] {
    return [];
  }
}

abstract class PlaybackGateDecorator implements PlaybackGate {
  private readonly outstandingNotice: NoticeVersion | null;

  protected constructor(
    private readonly wrappedGate: PlaybackGate,
    notice: NoticeVersion | null,
    acknowledgedVersions: readonly NoticeVersion[],
  ) {
    this.outstandingNotice =
      notice !== null && !acknowledgedVersions.includes(notice) ? notice : null;
  }

  canPlay(): boolean {
    return this.wrappedGate.canPlay() && this.outstandingNotice === null;
  }

  getRequiredNotices(): NoticeVersion[] {
    const notices = this.wrappedGate.getRequiredNotices();
    return this.outstandingNotice === null ? notices : [...notices, this.outstandingNotice];
  }
}

export class IntensityWarningDecorator extends PlaybackGateDecorator {
  constructor(
    wrappedGate: PlaybackGate,
    video: PlaybackVideo,
    acknowledgedVersions: readonly NoticeVersion[],
  ) {
    // MODERATE is the provisional higher-intensity threshold pending Nursing review.
    super(
      wrappedGate,
      video.intensity === "MODERATE" ? PLAYBACK_NOTICE_VERSIONS.intensity : null,
      acknowledgedVersions,
    );
  }
}

export class PremiumNoticeDecorator extends PlaybackGateDecorator {
  constructor(
    wrappedGate: PlaybackGate,
    video: PlaybackVideo,
    acknowledgedVersions: readonly NoticeVersion[],
  ) {
    super(
      wrappedGate,
      video.access === "PREMIUM" ? PLAYBACK_NOTICE_VERSIONS.premium : null,
      acknowledgedVersions,
    );
  }
}

/** Pass acknowledgement versions loaded for this signed-in user and video. */
export function createPlaybackGate(
  video: PlaybackVideo,
  viewer: PlaybackViewer | null,
  acknowledgedVersions: readonly NoticeVersion[] = [],
): PlaybackGate {
  const versions = viewer ? acknowledgedVersions : [];
  const basicGate = new BasicPlaybackGate(video, viewer);
  const intensityGate = new IntensityWarningDecorator(basicGate, video, versions);
  return new PremiumNoticeDecorator(intensityGate, video, versions);
}

/** Returns unique versions to record, or null if the submission should be rejected. */
export function validatePlaybackAcknowledgements(
  video: PlaybackVideo,
  viewer: PlaybackViewer | null,
  submittedVersions: readonly NoticeVersion[],
): NoticeVersion[] | null {
  if (!viewer || !canView(video, viewer) || submittedVersions.length === 0) return null;

  // Include previously acknowledged versions so retries still validate.
  const applicableVersions = createPlaybackGate(video, viewer).getRequiredNotices();
  const uniqueVersions = [...new Set(submittedVersions)];

  return uniqueVersions.every((version) => applicableVersions.includes(version))
    ? uniqueVersions
    : null;
}
