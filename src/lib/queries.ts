import "server-only";

import { prisma } from "./db";
import type { Viewer } from "./auth";
import { evaluateAccess, inEarlyAccess } from "./access";
import { PAGE_SIZE, toOrderBy, toWhere, type CatalogFilters } from "./catalog";
import {
  ACCESS_LABEL,
  deriveMemberStatus,
  formatDuration,
  INTENSITY_LABEL,
  STANCE_LABEL,
  stancesForTrack,
  type AccessLevel,
  type Intensity,
  type MemberStatus,
  type Plan,
  type Stance,
  type Track,
  type VideoStatus,
  wholeMinutes,
} from "./domain";
import { videoArt } from "./art";
import { resolvePlayback, resolvePoster, type Playback } from "./media";
import { localDay, shiftDay, streakFromDays, weeklyMinutes } from "./practice";
import { serializeTranscript } from "./transcript";
import type { RosterFilter, VideoFilter } from "./validation";
import { containing } from "./utils";

// ---------------------------------------------------------------------------
// Catalog
// ---------------------------------------------------------------------------

export type VideoCard = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  categoryName: string;
  masterName: string | null;
  levelName: string | null;
  intensity: Intensity;
  stance: Stance;
  durationSeconds: number;
  access: AccessLevel;
  status: VideoStatus;
  thumbnailUrl: string | null;
  /** Always populated, even when locked — "no surprises" (spec §6.7). */
  metaLine: string;
  durationLabel: string;
  accessLabel: string;
  /** Why this viewer cannot play it, or null when they can. */
  lock: Lock | null;
  /** ISO date while the video is Premium-only ahead of its general release. */
  earlyAccessUntil: string | null;
  percent: number;
};

/** An access decision in a form that can be sent to the browser. */
export type Lock = {
  reason: "PLAN" | "EARLY_ACCESS" | "SAFETY";
  requiredPlan?: Plan;
  opensAt?: string;
};

const videoInclude = {
  category: true,
  master: true,
  level: true,
} as const;

type VideoRow = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  intensity: string;
  stance: string;
  duration: number;
  access: string;
  status: string;
  thumbnailUrl: string | null;
  muxPlaybackId: string | null;
  earlyAccessUntil: Date | null;
  category: { name: string };
  master: { name: string } | null;
  level: { name: string } | null;
};

export function lockFor(
  video: { access: string; intensity: string; earlyAccessUntil: Date | null },
  viewer: Viewer | null,
): Lock | null {
  const decision = evaluateAccess(
    {
      access: video.access as AccessLevel,
      intensity: video.intensity as Intensity,
      earlyAccessUntil: video.earlyAccessUntil,
    },
    viewer,
  );
  if (decision.allowed) return null;
  return {
    reason: decision.reason,
    requiredPlan: decision.requiredPlan,
    opensAt: decision.opensAt?.toISOString(),
  };
}

function toCard(video: VideoRow, viewer: Viewer | null, percent = 0): VideoCard {
  const access = video.access as AccessLevel;
  const intensity = video.intensity as Intensity;
  const stance = video.stance as Stance;

  return {
    id: video.id,
    slug: video.slug,
    title: video.title,
    summary: video.summary,
    categoryName: video.category.name,
    masterName: video.master?.name ?? null,
    levelName: video.level?.name ?? null,
    intensity,
    stance,
    durationSeconds: video.duration,
    access,
    status: video.status as VideoStatus,
    thumbnailUrl: resolvePoster(video) ?? videoArt(video.slug, video.category.name),
    metaLine: [
      INTENSITY_LABEL[intensity],
      STANCE_LABEL[stance],
      video.category.name,
      formatDuration(video.duration),
    ].join(" · "),
    durationLabel: formatDuration(video.duration),
    accessLabel: ACCESS_LABEL[access],
    lock: lockFor(video, viewer),
    earlyAccessUntil: inEarlyAccess(video, new Date()) ? video.earlyAccessUntil!.toISOString() : null,
    percent,
  };
}

export type CatalogPage = {
  videos: (VideoCard & { saved: Record<string, boolean> })[];
  total: number;
  page: number;
  pages: number;
};

export async function getCatalog(
  filters: CatalogFilters,
  viewer: Viewer | null,
): Promise<CatalogPage> {
  const where = toWhere(filters);
  const total = await prisma.video.count({ where });
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(filters.page, pages);

  const rows = await prisma.video.findMany({
    where,
    include: videoInclude,
    orderBy: toOrderBy(filters.sort),
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
  });
  const ids = rows.map((row) => row.id);
  const [progress, saved] = await Promise.all([
    viewer ? progressMap(viewer.id, ids) : new Map<string, number>(),
    viewer ? savedMap(viewer.id, ids) : new Map<string, Record<string, boolean>>(),
  ]);
  return {
    videos: rows.map((v) => ({
      ...toCard(v, viewer, progress.get(v.id) ?? 0),
      saved: saved.get(v.id) ?? {},
    })),
    total,
    page,
    pages,
  };
}

export async function getCatalogFacets() {
  const [categories, masters, levels] = await Promise.all([
    prisma.category.findMany({ orderBy: { name: "asc" } }),
    prisma.master.findMany({ orderBy: { name: "asc" } }),
    prisma.level.findMany({ orderBy: { order: "asc" } }),
  ]);
  return { categories, masters, levels };
}

async function progressMap(userId: string, videoIds: string[]): Promise<Map<string, number>> {
  const rows = await prisma.progress.findMany({ where: { userId, videoId: { in: videoIds } } });
  return new Map(rows.map((r) => [r.videoId, r.percent]));
}

async function savedMap(
  userId: string,
  videoIds: string[],
): Promise<Map<string, Record<string, boolean>>> {
  const rows = await prisma.savedVideo.findMany({ where: { userId, videoId: { in: videoIds } } });
  const map = new Map<string, Record<string, boolean>>();
  for (const row of rows) {
    const entry = map.get(row.videoId) ?? {};
    entry[row.kind] = true;
    map.set(row.videoId, entry);
  }
  return map;
}

// ---------------------------------------------------------------------------
// Video detail
// ---------------------------------------------------------------------------

export type VideoDetail = VideoCard & {
  /** Null when locked, or when the video has no file yet. */
  playback: Playback | null;
  positionSeconds: number;
  transcript: { id: string; startSeconds: number; timecode: string; text: string }[];
  chapters: {
    id: string;
    title: string;
    completeLabel: string;
    lessons: { id: string; title: string; durationLabel: string; done: boolean }[];
  }[];
  lessonsTotal: number;
  lessonsDone: number;
  saved: Record<string, boolean>;
};

export async function getVideoDetail(
  idOrSlug: string,
  viewer: Viewer | null,
): Promise<VideoDetail | null> {
  const video = await prisma.video.findFirst({
    where: { OR: [{ id: idOrSlug }, { slug: idOrSlug }] },
    include: {
      ...videoInclude,
      transcriptLines: { orderBy: { startSeconds: "asc" } },
      chapters: { orderBy: { order: "asc" }, include: { lessons: { orderBy: { order: "asc" } } } },
    },
  });
  if (!video) return null;
  if (video.status !== "PUBLISHED" && viewer?.role !== "ADMIN") return null;

  const [progress, completions, saved] = await Promise.all([
    viewer
      ? prisma.progress.findUnique({ where: { userId_videoId: { userId: viewer.id, videoId: video.id } } })
      : null,
    viewer
      ? prisma.lessonCompletion.findMany({
          where: { userId: viewer.id, lesson: { chapter: { videoId: video.id } } },
        })
      : [],
    viewer ? prisma.savedVideo.findMany({ where: { userId: viewer.id, videoId: video.id } }) : [],
  ]);

  const doneIds = new Set(completions.map((c) => c.lessonId));
  const card = toCard(video, viewer, progress?.percent ?? 0);

  let lessonsTotal = 0;
  let lessonsDone = 0;
  const chapters = video.chapters.map((chapter) => {
    const lessons = chapter.lessons.map((lesson) => {
      lessonsTotal += 1;
      const done = doneIds.has(lesson.id);
      if (done) lessonsDone += 1;
      return {
        id: lesson.id,
        title: lesson.title,
        durationLabel: formatDuration(lesson.duration),
        done,
      };
    });
    const chapterDone = lessons.filter((l) => l.done).length;
    return {
      id: chapter.id,
      title: chapter.title,
      completeLabel: `${chapterDone} of ${lessons.length} complete`,
      lessons,
    };
  });

  return {
    ...card,
    // A locked video never receives a playable source — the lock is enforced on
    // the server, not by hiding a play button (spec §6.7).
    playback: card.lock ? null : resolvePlayback(video),
    positionSeconds: progress?.positionSeconds ?? 0,
    transcript: video.transcriptLines.map((line) => ({
      id: line.id,
      startSeconds: line.startSeconds,
      timecode: `${Math.floor(line.startSeconds / 60)}:${String(line.startSeconds % 60).padStart(2, "0")}`,
      text: line.text,
    })),
    chapters,
    lessonsTotal,
    lessonsDone,
    saved: Object.fromEntries(saved.map((s) => [s.kind, true])),
  };
}

// ---------------------------------------------------------------------------
// Dashboard (spec §6.4)
// ---------------------------------------------------------------------------

export type DashboardData = {
  stats: { streak: number; minutesThisMonth: number; sessions: number; lessonsComplete: number };
  weeklyMinutes: { week: string; minutes: number }[];
  /** The last seven days, oldest first; the last one is today. */
  lastSevenDays: { day: string; minutes: number }[];
  focusBreakdown: { label: string; minutes: number; percent: number }[];
  suggested: VideoCard | null;
  mood: number | null;
  follows: {
    categories: { id: string; name: string; following: boolean }[];
    masters: { id: string; name: string; style: string | null; following: boolean }[];
    levels: { id: string; name: string; following: boolean }[];
    count: number;
  };
  newForYou: (VideoCard & { reason: string })[];
  library: Record<string, (VideoCard & { progressLabel: string })[]>;
};

export async function getDashboardData(viewer: Viewer): Promise<DashboardData> {
  const today = localDay(new Date(), viewer.timezone);

  const [progressRows, practice, completions, moods, categories, masters, levels, follows, savedRows] =
    await Promise.all([
      prisma.progress.findMany({
        where: { userId: viewer.id },
        include: { video: { include: videoInclude } },
      }),
      getPractice(viewer.id),
      prisma.lessonCompletion.findMany({ where: { userId: viewer.id } }),
      prisma.moodCheckIn.findMany({
        where: { userId: viewer.id },
        orderBy: { createdAt: "desc" },
        take: 1,
      }),
      prisma.category.findMany({ orderBy: { name: "asc" } }),
      prisma.master.findMany({ orderBy: { name: "asc" } }),
      prisma.level.findMany({ orderBy: { order: "asc" } }),
      prisma.follow.findMany({ where: { userId: viewer.id } }),
      prisma.savedVideo.findMany({
        where: { userId: viewer.id, video: { status: "PUBLISHED" } },
        include: { video: { include: videoInclude } },
      }),
    ]);

  // --- stats ---------------------------------------------------------------
  const month = today.slice(0, 7);
  const stats = {
    streak: streakFromDays(practice.map((row) => row.day), today),
    minutesThisMonth: toMinutes(practice.filter((row) => row.day.startsWith(month))),
    sessions: progressRows.filter((p) => p.percent > 0).length,
    lessonsComplete: completions.length,
  };

  // --- charts --------------------------------------------------------------
  const byCategory = new Map<string, number>();
  for (const row of practice) {
    byCategory.set(row.category, (byCategory.get(row.category) ?? 0) + row.seconds);
  }
  const totalSeconds = [...byCategory.values()].reduce((a, b) => a + b, 0);
  const focusBreakdown = [...byCategory.entries()]
    .map(([label, seconds]) => ({
      label,
      minutes: Math.round(seconds / 60),
      percent: totalSeconds > 0 ? Math.round((seconds / totalSeconds) * 100) : 0,
    }))
    .sort((a, b) => b.minutes - a.minutes);

  // --- today's suggested session ------------------------------------------
  const suggested = await getSuggestedSession(viewer, progressRows);

  // --- follows -------------------------------------------------------------
  const followedCategoryIds = new Set(follows.filter((f) => f.categoryId).map((f) => f.categoryId!));
  const followedMasterIds = new Set(follows.filter((f) => f.masterId).map((f) => f.masterId!));
  const followedLevelIds = new Set(follows.filter((f) => f.levelId).map((f) => f.levelId!));

  // --- followed videos (feeds both "New for you" and My Library) -----------
  const candidates =
    follows.length > 0
      ? await prisma.video.findMany({
          where: {
            status: "PUBLISHED",
            OR: [
              { categoryId: { in: [...followedCategoryIds] } },
              { masterId: { in: [...followedMasterIds] } },
              { levelId: { in: [...followedLevelIds] } },
            ],
          },
          include: videoInclude,
          orderBy: toOrderBy("newest"),
        })
      : [];

  const progressByVideo = new Map(progressRows.map((p) => [p.videoId, p.percent]));
  const newForYou = candidates.slice(0, 8).map((video) => {
    const reasons: string[] = [];
    if (followedCategoryIds.has(video.categoryId)) reasons.push(video.category.name);
    if (video.masterId && followedMasterIds.has(video.masterId)) {
      reasons.push(`Master ${video.master!.name}`);
    }
    if (video.levelId && followedLevelIds.has(video.levelId)) reasons.push(video.level!.name);
    return {
      ...toCard(video, viewer, progressByVideo.get(video.id) ?? 0),
      reason: `Matches ${reasons.slice(0, 2).join(" · ")}`,
    };
  });

  // --- my library ----------------------------------------------------------
  const library: DashboardData["library"] = { subscribed: [], liked: [], favorite: [] };
  const withProgressLabel = (video: (typeof savedRows)[number]["video"]) => {
    const card = toCard(video, viewer, progressByVideo.get(video.id) ?? 0);
    return { ...card, progressLabel: card.percent >= 100 ? "Completed" : `${card.percent}% watched` };
  };
  for (const row of savedRows) {
    const bucket = library[row.kind];
    if (!bucket) continue;
    bucket.push(withProgressLabel(row.video));
  }
  // Subscribed also includes videos matching a followed category/master/level
  // (spec §6.4/6.5 — "Your subscriptions" should surface into My Library, not
  // only the "New for you" recommendations), deduped against explicit saves.
  const subscribedIds = new Set(library.subscribed.map((v) => v.id));
  for (const video of candidates) {
    if (subscribedIds.has(video.id)) continue;
    subscribedIds.add(video.id);
    library.subscribed.push(withProgressLabel(video));
  }

  return {
    stats,
    weeklyMinutes: weeklyMinutes(practice, today),
    lastSevenDays: Array.from({ length: 7 }, (_, index) => {
      const day = shiftDay(today, index - 6);
      return { day, minutes: toMinutes(practice.filter((row) => row.day === day)) };
    }),
    focusBreakdown,
    suggested,
    // Yesterday's answer is not today's.
    mood: moods[0] && localDay(moods[0].createdAt, viewer.timezone) === today ? moods[0].score : null,
    follows: {
      categories: categories.map((c) => ({
        id: c.id,
        name: c.name,
        following: followedCategoryIds.has(c.id),
      })),
      masters: masters.map((m) => ({
        id: m.id,
        name: m.name,
        style: m.style,
        following: followedMasterIds.has(m.id),
      })),
      levels: levels.map((l) => ({ id: l.id, name: l.name, following: followedLevelIds.has(l.id) })),
      count: follows.length,
    },
    newForYou,
    library,
  };
}

type PracticeRow = { day: string; seconds: number; category: string };

async function getPractice(userId: string): Promise<PracticeRow[]> {
  const rows = await prisma.practiceDay.findMany({
    where: { userId },
    include: { video: { select: { category: { select: { name: true } } } } },
  });
  return rows.map((row) => ({
    day: row.day.toISOString().slice(0, 10),
    seconds: row.seconds,
    category: row.video.category.name,
  }));
}

function toMinutes(rows: { seconds: number }[]): number {
  return Math.round(rows.reduce((sum, row) => sum + row.seconds, 0) / 60);
}

/**
 * The next session for this member: first one they have already begun, then one
 * they have not, then a favourite to repeat. Only videos they can actually play,
 * so the main button on the dashboard never leads to a locked page.
 */
async function getSuggestedSession(
  viewer: Viewer,
  progress: { videoId: string; percent: number; updatedAt: Date }[],
): Promise<VideoCard | null> {
  const candidates = await prisma.video.findMany({
    where: {
      status: "PUBLISHED",
      ...(viewer.track ? { stance: { in: stancesForTrack(viewer.track) } } : {}),
    },
    include: videoInclude,
    orderBy: toOrderBy("recommended"),
  });
  const percent = new Map(progress.map((row) => [row.videoId, row.percent]));
  const playable = candidates
    .map((video) => toCard(video, viewer, percent.get(video.id) ?? 0))
    .filter((card) => card.lock === null);

  const lastOpened = [...progress].sort((a, b) => +b.updatedAt - +a.updatedAt);
  const unfinished = lastOpened
    .filter((row) => row.percent > 0 && row.percent < 90)
    .map((row) => playable.find((card) => card.id === row.videoId))
    .find(Boolean);
  return unfinished ?? playable.find((card) => card.percent === 0) ?? playable[0] ?? null;
}

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

export type NotificationItem = {
  id: string;
  title: string;
  reason: string;
  createdAt: string;
  read: boolean;
  /** Absent for announcements. */
  video: { slug: string; access: AccessLevel; accessLabel: string; lock: Lock | null } | null;
};

export async function getNotifications(
  viewer: Viewer,
  { take = 20, skip = 0 } = {},
): Promise<{ items: NotificationItem[]; unread: number; total: number }> {
  // A video taken back to draft keeps its notices, but they would lead nowhere.
  const where = {
    userId: viewer.id,
    OR: [{ videoId: null }, { video: { status: "PUBLISHED" } }],
  };
  const [rows, unread, total] = await Promise.all([
    prisma.notification.findMany({
      where,
      include: { video: true },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take,
      skip,
    }),
    prisma.notification.count({ where: { ...where, read: false } }),
    prisma.notification.count({ where }),
  ]);

  return {
    items: rows.map(({ video, ...n }) => ({
      id: n.id,
      title: n.title ?? video?.title ?? "",
      reason: n.reason,
      createdAt: n.createdAt.toISOString(),
      read: n.read,
      video: video
        ? {
            slug: video.slug,
            access: video.access as AccessLevel,
            accessLabel: ACCESS_LABEL[video.access as AccessLevel],
            lock: lockFor(video, viewer),
          }
        : null,
    })),
    unread,
    total,
  };
}

// ---------------------------------------------------------------------------
// Admin — reports & roster (spec §6.9, §6.11)
// ---------------------------------------------------------------------------

export type RosterRow = {
  id: string;
  name: string;
  email: string;
  avatar: string | null;
  age: number | null;
  track: Track | null;
  plan: Plan;
  joined: Date;
  sessions: number;
  progress: number;
  lastActiveAt: Date;
  status: MemberStatus;
  suspended: boolean;
};

export async function getRoster(filter: RosterFilter): Promise<RosterRow[]> {
  const users = await prisma.user.findMany({
    where: {
      role: "MEMBER",
      ...(filter.name ? {
            OR: [
              { name: containing(filter.name) },
              { email: containing(filter.name) },
            ],
          } : {}),
      ...(filter.track ? { track: filter.track } : {}),
      ...(filter.plan ? { plan: filter.plan } : {}),
      ...(filter.ageMin !== undefined || filter.ageMax !== undefined
        ? {
            age: {
              ...(filter.ageMin !== undefined ? { gte: filter.ageMin } : {}),
              ...(filter.ageMax !== undefined ? { lte: filter.ageMax } : {}),
            },
          }
        : {}),
    },
    include: { progress: true },
    orderBy: { name: "asc" },
  });

  const now = new Date();
  const rows = users.map((user) => {
    const sessions = user.progress.filter((p) => p.percent > 0).length;
    const averageProgress =
      user.progress.length > 0
        ? Math.round(user.progress.reduce((s, p) => s + p.percent, 0) / user.progress.length)
        : 0;

    return {
      id: user.id,
      name: user.name ?? user.email,
      email: user.email,
      avatar: user.avatar,
      age: user.age,
      track: (user.track as Track | null) ?? null,
      plan: user.plan as Plan,
      joined: user.createdAt,
      sessions,
      progress: averageProgress,
      lastActiveAt: user.lastActiveAt,
      status: deriveMemberStatus({ lastActiveAt: user.lastActiveAt, averageProgress }, now),
      suspended: user.suspendedAt !== null,
    };
  });
  // Status is worked out from activity, not stored, so it is filtered here.
  return filter.status ? rows.filter((row) => row.status === filter.status) : rows;
}

export type ReportSummary = {
  totalMembers: number;
  activeThisWeek: number;
  averageProgress: number;
  retention30: number;
  signupsByMonth: { month: string; count: number }[];
};

export async function getReportSummary(): Promise<ReportSummary> {
  const now = new Date();
  const weekAgo = new Date(now.getTime() - 7 * 86_400_000);
  const thirtyAgo = new Date(now.getTime() - 30 * 86_400_000);
  const sixtyAgo = new Date(now.getTime() - 60 * 86_400_000);

  const [totalMembers, activeThisWeek, progressAgg, members] = await Promise.all([
    prisma.user.count({ where: { role: "MEMBER" } }),
    prisma.user.count({ where: { role: "MEMBER", lastActiveAt: { gte: weekAgo } } }),
    prisma.progress.aggregate({ where: { user: { role: "MEMBER" } }, _avg: { percent: true } }),
    prisma.user.findMany({
      where: { role: "MEMBER" },
      select: { createdAt: true, lastActiveAt: true },
    }),
  ]);

  // 30-day retention cohort: of the members who joined between 60 and 30 days
  // ago, what share were active in the last 30 days?
  const cohort = members.filter((m) => m.createdAt >= sixtyAgo && m.createdAt < thirtyAgo);
  const retained = cohort.filter((m) => m.lastActiveAt >= thirtyAgo);
  const retention30 = cohort.length > 0 ? Math.round((retained.length / cohort.length) * 100) : 0;

  // Signups per month over the last 8 months.
  const signupsByMonth: { month: string; count: number }[] = [];
  for (let i = 7; i >= 0; i -= 1) {
    const start = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const end = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
    signupsByMonth.push({
      month: start.toLocaleString("en-US", { month: "short" }),
      count: members.filter((m) => m.createdAt >= start && m.createdAt < end).length,
    });
  }

  return {
    totalMembers,
    activeThisWeek,
    averageProgress: Math.round(progressAgg._avg.percent ?? 0),
    retention30,
    signupsByMonth,
  };
}

export async function getAdminCatalog(filter: VideoFilter = {}) {
  const videos = await prisma.video.findMany({
    where: { status: filter.status },
    include: videoInclude,
    orderBy: [{ createdAt: "desc" }],
  });
  return videos.map((v) => ({
    id: v.id,
    title: v.title,
    categoryName: v.category.name,
    masterName: v.master?.name ?? null,
    levelName: v.level?.name ?? null,
    durationLabel: formatDuration(v.duration),
    access: v.access as AccessLevel,
    status: v.status as VideoStatus,
    mediaError: v.mediaError,
    earlyAccessUntil: v.earlyAccessUntil,
  }));
}

/** Everything the video edit screen needs: fields, syllabus, transcript. */
export async function getVideoForEdit(videoId: string) {
  const video = await prisma.video.findUnique({
    where: { id: videoId },
    include: {
      chapters: {
        orderBy: { order: "asc" },
        include: {
          lessons: {
            orderBy: { order: "asc" },
            include: { _count: { select: { completions: true } } },
          },
        },
      },
      transcriptLines: { orderBy: { startSeconds: "asc" } },
      _count: { select: { progress: true, savedBy: true, notifications: true } },
    },
  });
  if (!video) return null;

  return {
    id: video.id,
    title: video.title,
    slug: video.slug,
    summary: video.summary,
    categoryId: video.categoryId,
    masterId: video.masterId,
    levelId: video.levelId,
    access: video.access as AccessLevel,
    status: video.status as VideoStatus,
    intensity: video.intensity as Intensity,
    stance: video.stance as Stance,
    durationMinutes: wholeMinutes(video.duration),
    sourceUrl: video.sourceUrl,
    muxPlaybackId: video.muxPlaybackId,
    hasUpload: Boolean(video.mediaKey ?? video.muxPlaybackId),
    thumbnailUrl: video.thumbnailUrl,
    mediaError: video.mediaError,
    earlyAccessUntil: video.earlyAccessUntil?.toISOString().slice(0, 10) ?? "",
    createdAt: video.createdAt,
    publishedAt: video.publishedAt,
    counts: video._count,
    chapters: video.chapters.map((chapter) => ({
      id: chapter.id,
      title: chapter.title,
      lessons: chapter.lessons.map((lesson) => ({
        id: lesson.id,
        title: lesson.title,
        durationMinutes: wholeMinutes(lesson.duration),
        completions: lesson._count.completions,
      })),
    })),
    /** Serialised for the bulk transcript editor as `m:ss  text`. */
    transcriptText: serializeTranscript(video.transcriptLines),
  };
}

export type VideoForEdit = NonNullable<Awaited<ReturnType<typeof getVideoForEdit>>>;

/**
 * Member detail for the admin console. Read-only: v1 has no destructive member
 * actions (spec §6.11), and health answers are shown because staff need them to
 * support the member — hence the confidentiality notice on the page.
 */
export async function getMemberDetail(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      healthAnswers: true,
      subscription: true,
      practiceDays: true,
      progress: { include: { video: { include: videoInclude } }, orderBy: { updatedAt: "desc" } },
      follows: { include: { category: true, master: true, level: true } },
      classes: { include: { event: { select: { id: true, title: true } } }, orderBy: { createdAt: "asc" } },
      moodCheckIns: { orderBy: { createdAt: "desc" }, take: 10 },
      savedVideos: { include: { video: true } },
      notifications: { include: { video: true }, orderBy: { createdAt: "desc" }, take: 10 },
      lessonCompletions: { include: { lesson: true } },
    },
  });
  if (!user || user.role !== "MEMBER") return null;

  const averageProgress =
    user.progress.length > 0
      ? Math.round(user.progress.reduce((sum, p) => sum + p.percent, 0) / user.progress.length)
      : 0;

  return {
    id: user.id,
    name: user.name ?? user.email,
    email: user.email,
    username: user.username,
    avatar: user.avatar,
    age: user.age,
    plan: user.plan as Plan,
    track: (user.track as Track | null) ?? null,
    createdAt: user.createdAt,
    lastActiveAt: user.lastActiveAt,
    suspendedAt: user.suspendedAt,
    billing: user.subscription
      ? {
          provider: user.subscription.provider,
          currentPeriodEnd: user.subscription.currentPeriodEnd,
          pendingPlan: user.subscription.pendingPlan as Plan | null,
        }
      : null,
    status: deriveMemberStatus({ lastActiveAt: user.lastActiveAt, averageProgress }),
    averageProgress,
    totalMinutes: toMinutes(user.practiceDays),
    sessions: user.progress.filter((p) => p.percent > 0).length,
    lessonsComplete: user.lessonCompletions.length,
    streak: streakFromDays(
      user.practiceDays.map((row) => row.day.toISOString().slice(0, 10)),
      localDay(new Date(), user.timezone),
    ),
    healthAnswers: user.healthAnswers,
    progress: user.progress.map((row) => ({
      id: row.id,
      title: row.video.title,
      slug: row.video.slug,
      categoryName: row.video.category.name,
      percent: row.percent,
      minutes: Math.round(row.secondsWatched / 60),
      updatedAt: row.updatedAt,
    })),
    follows: user.follows.map((follow) => ({
      id: follow.id,
      kind: follow.kind,
      label:
        follow.category?.name ??
        (follow.master ? `Master ${follow.master.name}` : (follow.level?.name ?? "—")),
    })),
    classes: user.classes.map((row) => row.event),
    saved: user.savedVideos.map((row) => ({
      id: row.id,
      kind: row.kind,
      title: row.video.title,
    })),
    moods: user.moodCheckIns.map((row) => ({
      id: row.id,
      score: row.score,
      createdAt: row.createdAt,
    })),
    notifications: user.notifications.map((row) => ({
      id: row.id,
      title: row.title ?? row.video?.title ?? "",
      reason: row.reason,
      read: row.read,
      createdAt: row.createdAt,
    })),
  };
}

export type MemberDetail = NonNullable<Awaited<ReturnType<typeof getMemberDetail>>>;

export async function getLevelsWithVideos() {
  const [levels, videos] = await Promise.all([
    prisma.level.findMany({
      orderBy: { order: "asc" },
      include: { videos: { orderBy: [{ levelOrder: "asc" }, { createdAt: "asc" }] } },
    }),
    prisma.video.findMany({ orderBy: { title: "asc" } }),
  ]);

  return {
    levels: levels.map((level, index) => ({
      id: level.id,
      name: level.name,
      description: level.description,
      order: level.order,
      badge: `LVL ${index}`,
      videos: level.videos.map((v) => ({
        id: v.id,
        title: v.title,
        durationLabel: formatDuration(v.duration),
      })),
    })),
    allVideos: videos.map((v) => ({
      id: v.id,
      title: v.title,
      durationLabel: formatDuration(v.duration),
      levelId: v.levelId,
    })),
  };
}

/** What the post editor offers to choose from. */
export async function getPostChoices() {
  const [categories, posts, authors] = await Promise.all([
    prisma.category.findMany({ orderBy: { name: "asc" }, select: { name: true } }),
    prisma.blogPost.findMany({ select: { category: true, tags: true } }),
    prisma.teamMember.findMany({ orderBy: { order: "asc" }, select: { id: true, name: true } }),
  ]);
  const names = [
    ...categories.map((category) => category.name),
    "Community",
    "Wellbeing",
    ...posts.map((post) => post.category).filter(Boolean),
  ];
  return {
    categoryNames: [...new Set(names)],
    tagNames: [...new Set(posts.flatMap((post) => post.tags))].sort(),
    authors,
  };
}
