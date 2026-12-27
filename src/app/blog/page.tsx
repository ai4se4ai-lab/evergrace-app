import type { Metadata } from "next";
import Link from "next/link";

import { PostCard, postSummary } from "@/components/post-card";
import { ReadAloudHeading } from "@/components/preferences-provider";
import { Eyebrow } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { site } from "@/content/site";
import { prisma } from "@/lib/db";
import { livePosts } from "@/lib/journal";
import { stripEmpty } from "@/lib/search-params";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: site.journal,
  alternates: { types: { "application/rss+xml": "/blog/feed.xml" } },
};

// Reads content that only ever lives in Postgres, and the Docker build stage
// has no DATABASE_URL (see docs/DEPLOYMENT.md) — force SSR so `next build`
// doesn't try to prerender this page against a database that isn't there.
export const dynamic = "force-dynamic";

type Filters = { q?: string; category?: string; tag?: string };

const address = (filters: Filters) => {
  const query = new URLSearchParams(stripEmpty(filters)).toString();
  return query ? `/blog?${query}` : "/blog";
};

export default async function BlogIndexPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const given: Filters = stripEmpty(await searchParams);
  const { category, tag } = given;
  const q = given.q?.trim().slice(0, 100);
  const live = livePosts();
  const contains = { contains: q, mode: "insensitive" as const };

  const [posts, categories] = await Promise.all([
    prisma.blogPost.findMany({
      where: {
        ...live,
        ...(category ? { category } : {}),
        ...(tag ? { tags: { has: tag } } : {}),
        ...(q
          ? { OR: [{ title: contains }, { excerpt: contains }, { body: contains }, { tags: { has: q } }] }
          : {}),
      },
      orderBy: { publishedAt: "desc" },
      select: { id: true, ...postSummary },
    }),
    prisma.blogPost.findMany({
      where: live,
      distinct: ["category"],
      orderBy: { category: "asc" },
      select: { category: true },
    }),
  ]);
  const filtered = Boolean(q || category || tag);

  return (
    <main className="shell pb-[90px] pt-14">
      <ReadAloudHeading text={`${site.journal}. Stories, tips and gentle guidance.`} />

      <Eyebrow>{site.journal}</Eyebrow>
      <h1 className="m-0 mb-2 mt-4 text-[2.7em] tracking-[-0.02em]">
        Stories, tips &amp; gentle guidance
      </h1>
      <p className="mb-8 max-w-[52ch] text-[1.25em] text-muted">
        Short, practical reads on balance, safety, breathing, and living actively — written for you.
      </p>

      <form action="/blog" role="search" className="mb-5 flex max-w-[620px] flex-wrap gap-3">
        {category ? <input type="hidden" name="category" value={category} /> : null}
        {tag ? <input type="hidden" name="tag" value={tag} /> : null}
        <Input
          key={q}
          type="search"
          name="q"
          defaultValue={q}
          aria-label="Search the journal"
          placeholder="Search the journal"
          className="min-w-[180px] flex-1 bg-surface"
        />
        <Button type="submit">Search</Button>
      </form>

      <nav aria-label="Topics" className="mb-8 flex flex-wrap gap-2.5">
        {[undefined, ...categories.map((row) => row.category)].map((name) => (
          <Link
            key={name ?? ""}
            href={address({ q, category: name })}
            aria-current={!tag && name === category ? "true" : undefined}
            className={cn(
              "inline-flex min-h-touch items-center rounded-full border-2 px-5 font-semibold",
              !tag && name === category
                ? "border-accent bg-accent text-onaccent"
                : "border-line bg-surface text-fg hover:border-accent",
            )}
          >
            {name ?? "All topics"}
          </Link>
        ))}
      </nav>

      {filtered ? (
        <p className="mb-6 text-[1.08em]" role="status">
          {posts.length === 0 ? "No posts" : posts.length === 1 ? "1 post" : `${posts.length} posts`}
          {q ? ` matching “${q}”` : ""}
          {category ? ` in ${category}` : ""}
          {tag ? ` tagged “${tag}”` : ""}.{" "}
          <Link href="/blog" className="font-bold text-accent-dark underline">
            Show everything
          </Link>
        </p>
      ) : posts.length === 0 ? (
        <p className="text-[1.08em]">The first post is on its way.</p>
      ) : null}

      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {posts.map((post) => (
          <PostCard key={post.id} post={post} />
        ))}
      </div>

      <p className="mb-0 mt-10">
        <a href="/blog/feed.xml" className="font-semibold text-accent-dark underline">
          Follow the journal by RSS
        </a>
      </p>
    </main>
  );
}
