/**
 * Safety notice copy shown before playback (Nursing checklist item 28).
 *
 * PLACEHOLDER WORDING: pending Nursing sign-off and Communication review. This
 * file is the single seam for it: replacing the text here updates every notice
 * dialog, and nothing else needs to change.
 *
 * Wording and versions are separate on purpose. Fixing a typo can stay on the
 * same version. A change members must read again needs a new version string in
 * `PLAYBACK_NOTICE_VERSIONS` (src/lib/playback-gate.ts) plus a matching entry
 * here, because acknowledgements are stored per version.
 */

import type { NoticeVersion, PLAYBACK_NOTICE_VERSIONS } from "@/lib/playback-gate";

export type PlaybackNoticeCopy = {
  /** Short label shown in bold, e.g. "Moderate intensity". */
  label: string;
  /** One or two plain sentences the member reads before playback. */
  body: string;
};

type KnownNoticeVersion = (typeof PLAYBACK_NOTICE_VERSIONS)[keyof typeof PLAYBACK_NOTICE_VERSIONS];

// `satisfies` makes the build fail if a new notice version has no copy.
export const PLAYBACK_NOTICE_COPY = {
  "intensity-v1": {
    label: "Moderate intensity",
    body: "This session is more active than our gentle classes and may include standing balance work. Keep a sturdy chair or counter within reach, go at your own pace, and stop if you feel dizzy, short of breath, or unsteady.",
  },
  "premium-v1": {
    label: "Premium session",
    body: "Premium sessions build on earlier levels and can be more demanding. If you have had recent surgery, a recent fall, or a change in your health, check with your doctor or care team before you start.",
  },
} satisfies Record<KnownNoticeVersion, PlaybackNoticeCopy>;

/** Shown under every notice. */
export const PLAYBACK_NOTICE_DISCLAIMER =
  "This guidance does not replace advice from your doctor or care team.";

const FALLBACK_COPY: PlaybackNoticeCopy = {
  label: "Safety notice",
  body: "Please move carefully, keep support within reach, and stop if anything feels uncomfortable.",
};

/** Copy for a notice version; an unknown version still gets a safe generic notice. */
export function getPlaybackNoticeCopy(version: NoticeVersion): PlaybackNoticeCopy {
  return (PLAYBACK_NOTICE_COPY as Record<string, PlaybackNoticeCopy>)[version] ?? FALLBACK_COPY;
}
