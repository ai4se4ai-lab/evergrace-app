import type { Prisma } from "@prisma/client";

import { categoryReason, levelReason, masterReason } from "../domain";
import type { AnnouncementAudience } from "../events/types";

type FollowTarget = { categoryId: string | null; masterId: string | null; levelId: string | null };

export type VideoTopics = {
  categoryId: string;
  masterId: string | null;
  levelId: string | null;
  category: { name: string };
  master: { name: string } | null;
  level: { name: string } | null;
};

/**
 * Why someone hears about a video. Ordered most specific first: a member who
 * follows several matching things is told once, for the best reason.
 */
type AudienceStrategy = {
  /** Which followers this strategy selects, or null when it does not apply. */
  where(video: VideoTopics): Prisma.FollowWhereInput | null;
  matches(video: VideoTopics, follow: FollowTarget): boolean;
  reason(video: VideoTopics): string;
};

const VIDEO_AUDIENCES: AudienceStrategy[] = [
  {
    where: (v) => (v.masterId ? { masterId: v.masterId } : null),
    matches: (v, f) => v.masterId !== null && f.masterId === v.masterId,
    reason: (v) => masterReason(v.master!.name),
  },
  {
    where: (v) => (v.levelId ? { levelId: v.levelId } : null),
    matches: (v, f) => v.levelId !== null && f.levelId === v.levelId,
    reason: (v) => levelReason(v.level!.name),
  },
  {
    where: (v) => ({ categoryId: v.categoryId }),
    matches: (v, f) => f.categoryId === v.categoryId,
    reason: (v) => categoryReason(v.category.name),
  },
];

export function followWhere(video: VideoTopics): Prisma.FollowWhereInput {
  return {
    OR: VIDEO_AUDIENCES.map((audience) => audience.where(video)).filter((where) => where !== null),
  };
}

export function matchReason(video: VideoTopics, follows: FollowTarget[]): string | null {
  const audience = VIDEO_AUDIENCES.find((a) => follows.some((follow) => a.matches(video, follow)));
  return audience ? audience.reason(video) : null;
}

const ANNOUNCEMENT_AUDIENCES: Record<
  AnnouncementAudience,
  (value: string | undefined) => Prisma.UserWhereInput
> = {
  ALL: () => ({}),
  PLAN: (plan) => ({ plan }),
  CATEGORY: (categoryId) => ({ follows: { some: { categoryId } } }),
  CLASS: (eventId) => ({ classes: { some: { eventId } } }),
};

export const reachableMembers = { role: "MEMBER", suspendedAt: null } as const;

export function audienceWhere(audience: AnnouncementAudience, value?: string): Prisma.UserWhereInput {
  return { ...reachableMembers, ...ANNOUNCEMENT_AUDIENCES[audience](value) };
}
