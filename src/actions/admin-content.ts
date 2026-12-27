"use server";

import { revalidatePath } from "next/cache";

import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { slugify } from "@/lib/domain";
import { isLive, publicationTime } from "@/lib/journal";
import { inspect, readingMinutes } from "@/lib/markdown";
import {
  blogPostSchema,
  categorySchema,
  masterSchema,
  reorderSchema,
  teamMemberSchema,
} from "@/lib/validation";

import type { AdminResult } from "./admin";

/**
 * Content management for the reference data and marketing tables: categories,
 * masters, blog posts, and team members.
 *
 * Deletes are *refused* rather than cascaded wherever removing a row would
 * silently alter member-facing content — a category with videos in it, or an
 * instructor who is credited on a session. The admin is told what to fix first.
 */

// ---------------------------------------------------------------------------
// Categories (focus areas)
// ---------------------------------------------------------------------------

export async function saveCategory(input: unknown): Promise<AdminResult> {
  await requireAdmin();
  const parsed = categorySchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const { id, name, blurb } = parsed.data;

  const clash = await prisma.category.findFirst({
    where: { name, ...(id ? { NOT: { id } } : {}) },
  });
  if (clash) return { ok: false, message: `“${name}” already exists.` };

  if (id) {
    await prisma.category.update({ where: { id }, data: { name, blurb: blurb ?? "" } });
  } else {
    await prisma.category.create({ data: { name, blurb: blurb ?? "" } });
  }

  revalidateContent();
  return { ok: true, message: `Saved “${name}”.` };
}

export async function deleteCategory(categoryId: string): Promise<AdminResult> {
  await requireAdmin();

  const category = await prisma.category.findUnique({
    where: { id: categoryId },
    include: { _count: { select: { videos: true, follows: true } } },
  });
  if (!category) return { ok: false, message: "Unknown focus area." };

  // A category is required on Video, so removing one with videos would orphan
  // them. Refuse and say what to do.
  if (category._count.videos > 0) {
    return {
      ok: false,
      message: `“${category.name}” still has ${category._count.videos} video(s). Move them to another focus area first.`,
    };
  }

  await prisma.category.delete({ where: { id: categoryId } });

  revalidateContent();
  return {
    ok: true,
    message:
      category._count.follows > 0
        ? `Deleted “${category.name}” and ${category._count.follows} follow(s).`
        : `Deleted “${category.name}”.`,
  };
}

// ---------------------------------------------------------------------------
// Masters (instructors)
// ---------------------------------------------------------------------------

export async function saveMaster(input: unknown): Promise<AdminResult> {
  await requireAdmin();
  const parsed = masterSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const { id, name, style } = parsed.data;

  const clash = await prisma.master.findFirst({
    where: { name, ...(id ? { NOT: { id } } : {}) },
  });
  if (clash) return { ok: false, message: `“${name}” already exists.` };

  if (id) {
    await prisma.master.update({ where: { id }, data: { name, style: style || null } });
  } else {
    await prisma.master.create({ data: { name, style: style || null } });
  }

  revalidateContent();
  return { ok: true, message: `Saved “${name}”.` };
}

export async function deleteMaster(masterId: string): Promise<AdminResult> {
  await requireAdmin();

  const master = await prisma.master.findUnique({
    where: { id: masterId },
    include: { _count: { select: { videos: true, follows: true } } },
  });
  if (!master) return { ok: false, message: "Unknown instructor." };

  // `Video.masterId` is optional, so this would succeed — but it would quietly
  // strip the instructor credit from published sessions. Make it deliberate.
  if (master._count.videos > 0) {
    return {
      ok: false,
      message: `${master.name} is credited on ${master._count.videos} video(s). Reassign them first.`,
    };
  }

  await prisma.master.delete({ where: { id: masterId } });

  revalidateContent();
  return {
    ok: true,
    message:
      master._count.follows > 0
        ? `Deleted ${master.name} and ${master._count.follows} follow(s).`
        : `Deleted ${master.name}.`,
  };
}

// ---------------------------------------------------------------------------
// Blog posts
// ---------------------------------------------------------------------------

export type SavedPost = { id: string; slug: string; updatedAt: string; publishedAt: string | null };

export async function saveBlogPost(input: unknown): Promise<AdminResult & { post?: SavedPost }> {
  await requireAdmin();
  const parsed = blogPostSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const { id, slug: address, publish, publishOn, loadedAt, ...data } = parsed.data;

  const existing = id ? await prisma.blogPost.findUnique({ where: { id } }) : null;
  if (id && !existing) return { ok: false, message: "Unknown post." };
  if (existing && loadedAt && existing.updatedAt.toISOString() !== loadedAt) {
    return {
      ok: false,
      message:
        "Someone else saved this post while you were editing. Download your version, reload the page, then add your changes again.",
    };
  }

  const { words, localPictures } = inspect(data.body);
  if (publish && localPictures.length > 0) {
    return { ok: false, message: `Add the missing pictures first: ${localPictures.join(", ")}.` };
  }

  const now = new Date();
  const wasLive = isLive(existing, now);

  // Once a post has been public its address is fixed: changing it would break
  // every existing link to the post.
  let slug = existing?.slug ?? "";
  if (!wasLive) {
    slug = slugify(address || existing?.slug || data.title) || "post";
    const clash = await prisma.blogPost.findFirst({
      where: { slug, ...(id ? { NOT: { id } } : {}) },
    });
    if (clash) slug = `${slug}-${Date.now().toString(36).slice(-4)}`;
  }

  const values = {
    ...data,
    slug,
    tags: [...new Set(data.tags)],
    thumbnailUrl: data.thumbnailUrl || null,
    // Someone removed from the team since the editor was opened.
    authorId: data.authorId
      ? ((await prisma.teamMember.findUnique({ where: { id: data.authorId } }))?.id ?? null)
      : null,
    readMinutes: readingMinutes(words),
    publishedAt: publish ? publicationTime(publishOn, existing?.publishedAt ?? null, now) : null,
  };
  const post = existing
    ? await prisma.blogPost.update({ where: { id: existing.id }, data: values })
    : await prisma.blogPost.create({ data: values });

  revalidateBlog();
  const verb = !publish
    ? "Saved the draft"
    : !isLive(post, now)
      ? "Scheduled"
      : wasLive
        ? "Saved"
        : "Published";
  return {
    ok: true,
    message: `${verb} “${post.title}”.`,
    post: {
      id: post.id,
      slug,
      updatedAt: post.updatedAt.toISOString(),
      publishedAt: post.publishedAt?.toISOString() ?? null,
    },
  };
}

export async function deleteBlogPost(postId: string): Promise<AdminResult> {
  await requireAdmin();

  const post = await prisma.blogPost.findUnique({ where: { id: postId } });
  if (!post) return { ok: false, message: "Unknown post." };

  await prisma.blogPost.delete({ where: { id: postId } });

  revalidateBlog();
  return { ok: true, message: `Deleted “${post.title}”.` };
}

// ---------------------------------------------------------------------------
// Team members
// ---------------------------------------------------------------------------

export async function saveTeamMember(input: unknown): Promise<AdminResult> {
  await requireAdmin();
  const parsed = teamMemberSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const { id, initials, photoUrl, ...details } = parsed.data;
  const { name } = details;

  // Fall back to initials derived from the name, so the placeholder avatar always
  // has something to show.
  const resolvedInitials = (initials?.trim() || autoInitials(name)).toUpperCase();

  if (id) {
    await prisma.teamMember.update({
      where: { id },
      data: { ...details, initials: resolvedInitials, photoUrl: photoUrl || null },
    });
  } else {
    await prisma.teamMember.create({
      data: {
        ...details,
        initials: resolvedInitials,
        photoUrl: photoUrl || null,
        order: await prisma.teamMember.count(),
      },
    });
  }

  revalidatePath("/admin/content/team");
  revalidatePath("/about");
  return { ok: true, message: `Saved ${name}.` };
}

export async function deleteTeamMember(memberId: string): Promise<AdminResult> {
  await requireAdmin();

  const member = await prisma.teamMember.findUnique({ where: { id: memberId } });
  if (!member) return { ok: false, message: "Unknown team member." };

  await prisma.teamMember.delete({ where: { id: memberId } });

  const remaining = await prisma.teamMember.findMany({ orderBy: { order: "asc" } });
  await prisma.$transaction(
    remaining.map((row, index) =>
      prisma.teamMember.update({ where: { id: row.id }, data: { order: index } }),
    ),
  );

  revalidatePath("/admin/content/team");
  revalidatePath("/about");
  return { ok: true, message: `Removed ${member.name}.` };
}

export async function reorderTeam(input: unknown): Promise<AdminResult> {
  await requireAdmin();
  const { orderedIds } = reorderSchema.parse(input);

  // Atomic, so a reorder can never be half-applied.
  await prisma.$transaction(
    orderedIds.map((id, index) =>
      prisma.teamMember.update({ where: { id }, data: { order: index } }),
    ),
  );

  revalidatePath("/admin/content/team");
  revalidatePath("/about");
  return { ok: true };
}

// ---------------------------------------------------------------------------

function autoInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter((part) => /[a-z]/i.test(part))
    .slice(0, 2)
    .map((part) => part[0])
    .join("");
}

function revalidateContent(): void {
  revalidatePath("/admin/content/categories");
  revalidatePath("/admin/content/masters");
  revalidatePath("/admin/videos");
  revalidatePath("/library");
  revalidatePath("/");
}

function revalidateBlog(): void {
  revalidatePath("/admin/content/blog");
  revalidatePath("/blog");
  revalidatePath("/blog/[slug]", "page");
}
