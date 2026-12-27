import type { Metadata } from "next";

import { BlogManager } from "@/components/admin/blog-manager";
import { Card } from "@/components/ui/card";
import { requireStaffPage } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { postState } from "@/lib/journal";

export const metadata: Metadata = { title: "Journal posts" };

export default async function AdminBlogPage() {
  await requireStaffPage();

  const posts = await prisma.blogPost.findMany({
    // Drafts first, the one worked on last at the top.
    orderBy: [{ publishedAt: { sort: "desc", nulls: "first" } }, { updatedAt: "desc" }],
    select: {
      id: true, title: true, slug: true, category: true, excerpt: true, readMinutes: true, publishedAt: true,
    },
  });

  return (
    <Card>
      <BlogManager posts={posts.map((post) => ({ ...post, state: postState(post) }))} />
    </Card>
  );
}
