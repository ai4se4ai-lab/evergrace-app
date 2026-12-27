import type { Prisma } from "@prisma/client";
import { z } from "zod";

import { ACCESS_LEVELS, INTENSITIES, STANCES } from "./domain";
import { containing } from "./utils";

/** Library filters, sorting and paging (docs/specs CAT-1). Pure. */

export const SORTS = ["recommended", "newest", "popular", "shortest", "title"] as const;
export type Sort = (typeof SORTS)[number];
export const SORT_LABEL: Record<Sort, string> = {
  recommended: "Recommended order",
  newest: "Newest first",
  popular: "Most practised",
  shortest: "Shortest first",
  title: "A to Z",
};

export const LENGTHS = ["short", "medium", "long"] as const;
export type Length = (typeof LENGTHS)[number];
export const LENGTH_LABEL: Record<Length, string> = {
  short: "Under 10 min",
  medium: "10–15 min",
  long: "15 min or more",
};

export const PAGE_SIZE = 12;

// `.catch(undefined)`: these come from the address bar, and a stale or mistyped
// link should show the library, not an error.
const text = z.string().trim().min(1).max(100).optional().catch(undefined);
const filtersSchema = z.object({
  q: text,
  focus: text,
  intensity: z.enum(INTENSITIES).optional().catch(undefined),
  stance: z.enum(STANCES).optional().catch(undefined),
  master: text,
  level: text,
  access: z.enum(ACCESS_LEVELS).optional().catch(undefined),
  length: z.enum(LENGTHS).optional().catch(undefined),
  sort: z.enum(SORTS).catch("recommended"),
  page: z.coerce.number().int().min(1).max(10_000).catch(1),
});
export type CatalogFilters = z.infer<typeof filtersSchema>;

export function parseCatalogFilters(
  raw: Record<string, string | string[] | undefined>,
): CatalogFilters {
  const single = Object.fromEntries(
    Object.entries(raw).map(([key, value]) => [key, Array.isArray(value) ? value[0] : value]),
  );
  const parsed = filtersSchema.parse(single);
  return Object.fromEntries(
    Object.entries(parsed).filter(([, value]) => value !== undefined),
  ) as CatalogFilters;
}

const DURATION: Record<Length, Prisma.IntFilter> = {
  short: { lt: 600 },
  medium: { gte: 600, lt: 900 },
  long: { gte: 900 },
};

export function toWhere(filters: CatalogFilters): Prisma.VideoWhereInput {
  const and: Prisma.VideoWhereInput[] = [];
  if (filters.focus === "Seated") and.push({ stance: "SEATED" });
  else if (filters.focus) and.push({ category: { name: filters.focus } });
  if (filters.intensity) and.push({ intensity: filters.intensity });
  if (filters.stance) and.push({ stance: filters.stance });
  if (filters.master) and.push({ master: { name: filters.master } });
  if (filters.level) and.push({ levelId: filters.level });
  if (filters.access) and.push({ access: filters.access });
  if (filters.length) and.push({ duration: DURATION[filters.length] });
  if (filters.q) {
    const contains = containing(filters.q);
    and.push({
      OR: [
        { title: contains },
        { summary: contains },
        { category: { name: contains } },
        { master: { name: contains } },
      ],
    });
  }
  return { status: "PUBLISHED", AND: and };
}

/** Sort strategies. Each ends on `id` so rows never move between pages. */
const ORDER: Record<Sort, Prisma.VideoOrderByWithRelationInput[]> = {
  recommended: [{ level: { order: "asc" } }, { levelOrder: "asc" }, { createdAt: "asc" }],
  newest: [{ publishedAt: { sort: "desc", nulls: "last" } }],
  popular: [{ progress: { _count: "desc" } }],
  shortest: [{ duration: "asc" }],
  title: [{ title: "asc" }],
};

export function toOrderBy(sort: Sort): Prisma.VideoOrderByWithRelationInput[] {
  return [...ORDER[sort], { id: "asc" }];
}

export function catalogHref(current: CatalogFilters, patch: Partial<CatalogFilters>): string {
  const merged = { ...current, page: 1, ...patch };
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(merged)) {
    if (value === undefined || (key === "page" && value === 1)) continue;
    if (key === "sort" && value === "recommended") continue;
    params.set(key, String(value));
  }
  const query = params.toString();
  return query ? `/library?${query}` : "/library";
}
