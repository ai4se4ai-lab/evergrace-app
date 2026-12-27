import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PostEditor } from "@/components/admin/post-editor";
import { Card } from "@/components/ui/card";
import { requireStaffPage } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { dayOf } from "@/lib/journal";
import { getPostChoices } from "@/lib/queries";

export const metadata: Metadata = { title: "Edit post" };

const NOTICES = new Map([
  ["draft", "Saved the draft."],
  ["scheduled", "Scheduled. It appears on the journal on the day you chose."],
  ["published", "Published. It is on the journal now."],
]);

export default async function EditPostPage({
  params,
  searchParams,
}: {
  params: Promise<{ postId: string }>;
  searchParams: Promise<{ saved?: string | string[] }>;
}) {
  await requireStaffPage();
  const [{ postId }, { saved }] = await Promise.all([params, searchParams]);
  const [post, choices] = await Promise.all([
    prisma.blogPost.findUnique({ where: { id: postId } }),
    getPostChoices(),
  ]);
  if (!post) notFound();

  return (
    <Card>
      <PostEditor
        key={post.id}
        post={{
          title: post.title,
          slug: post.slug,
          category: post.category,
          tags: post.tags.join(", "),
          excerpt: post.excerpt,
          body: post.body,
          thumbnailUrl: post.thumbnailUrl ?? "",
          coverCaption: post.coverCaption,
          authorId: post.authorId ?? "",
          publishOn: post.publishedAt ? dayOf(post.publishedAt) : "",
        }}
        saved={{
          id: post.id,
          slug: post.slug,
          updatedAt: post.updatedAt.toISOString(),
          publishedAt: post.publishedAt?.toISOString() ?? null,
        }}
        notice={NOTICES.get(String(saved))}
        {...choices}
      />
    </Card>
  );
}
