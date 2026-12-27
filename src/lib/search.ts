import "server-only";

import type { Viewer } from "./auth";
import { prisma } from "./db";
import { EVENT_KIND_LABEL, type EventKind, formatDuration, PLAN_LABEL, STATUS_LABEL, type Plan, type VideoStatus } from "./domain";
import { formatDay, livePosts } from "./journal";
import { containing } from "./utils";

export type SearchHit = { href: string; label: string; hint: string };
export type SearchGroup = { label: string; hits: SearchHit[] };

const TAKE = 5;

/**
 * Quick search. Members find published videos and posts. In the console, staff
 * also find members and unpublished work, and results open the editing screens.
 */
export async function quickSearch(viewer: Viewer, text: string, inConsole: boolean): Promise<SearchGroup[]> {
  const q = text.trim().slice(0, 80);
  if (q.length < 2) return [];
  const staff = viewer.role === "ADMIN" && inConsole;
  const contains = containing(q);

  const [videos, posts, members, scheduled] = await Promise.all([
    prisma.video.findMany({
      where: {
        ...(staff ? {} : { status: "PUBLISHED" }),
        OR: [{ title: contains }, { summary: contains }, { category: { name: contains } }, { master: { name: contains } }],
      },
      select: { id: true, slug: true, title: true, duration: true, status: true, category: { select: { name: true } } },
      orderBy: { title: "asc" },
      take: TAKE,
    }),
    prisma.blogPost.findMany({
      where: { ...(staff ? {} : livePosts()), OR: [{ title: contains }, { excerpt: contains }] },
      select: { id: true, slug: true, title: true, category: true },
      orderBy: { updatedAt: "desc" },
      take: TAKE,
    }),
    staff
      ? prisma.user.findMany({
          where: { role: "MEMBER", OR: [{ name: contains }, { email: contains }, { username: contains }] },
          select: { id: true, name: true, email: true, plan: true },
          orderBy: { name: "asc" },
          take: TAKE,
        })
      : [],
    staff
      ? prisma.scheduleEvent.findMany({
          where: { OR: [{ title: contains }, { location: contains }] },
          select: { id: true, title: true, kind: true, startsOn: true },
          orderBy: { startsOn: "desc" },
          take: TAKE,
        })
      : [],
  ]);

  return [
    {
      label: "Members",
      hits: members.map((member) => ({
        href: `/admin/users/${member.id}`,
        label: member.name ?? member.email,
        hint: `${member.email} · ${PLAN_LABEL[member.plan as Plan]}`,
      })),
    },
    {
      label: "Videos",
      hits: videos.map((video) => ({
        href: staff ? `/admin/videos/${video.id}` : `/library/${video.slug}`,
        label: video.title,
        hint: [video.category.name, staff ? STATUS_LABEL[video.status as VideoStatus] : formatDuration(video.duration)].join(" · "),
      })),
    },
    {
      label: "Blog",
      hits: posts.map((post) => ({
        href: staff ? `/admin/content/blog/${post.id}` : `/blog/${post.slug}`,
        label: post.title,
        hint: post.category,
      })),
    },
    {
      label: "Calendar",
      hits: scheduled.map((event) => ({
        href: `/admin/calendar?event=${event.id}`,
        label: event.title,
        hint: `${EVENT_KIND_LABEL[event.kind as EventKind]}, from ${formatDay(event.startsOn)}`,
      })),
    },
  ].filter((group) => group.hits.length > 0);
}
