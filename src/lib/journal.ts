/** When a journal post is visible, and how its dates are written. */

type Dated = { publishedAt: Date | null };

export const isLive = (post: Dated | null, now = new Date()): boolean =>
  Boolean(post?.publishedAt && post.publishedAt <= now);

/** The same rule, for database queries. Drafts have no date, so never match. */
export const livePosts = (now = new Date()) => ({ publishedAt: { lte: now } });

export type PostState = "DRAFT" | "SCHEDULED" | "PUBLISHED";

export const postState = (post: Dated, now = new Date()): PostState =>
  !post.publishedAt ? "DRAFT" : isLive(post, now) ? "PUBLISHED" : "SCHEDULED";

export const dayOf = (date: Date): string => date.toISOString().slice(0, 10);

/**
 * When a post being published goes live. Keeps the exact time it already had
 * unless a different day is chosen, so correcting a typo never reorders posts.
 */
export function publicationTime(day: string | undefined, current: Date | null, now: Date): Date {
  if (!day) return current && current <= now ? current : now;
  if (current && dayOf(current) === day) return current;
  return day === dayOf(now) ? now : new Date(`${day}T00:00:00.000Z`);
}

/** In UTC, so that server and browser always write the same day. */
export const formatDay = (date: Date, month: "long" | "short" = "long"): string =>
  date.toLocaleDateString("en-US", { timeZone: "UTC", month, day: "numeric", year: "numeric" });
