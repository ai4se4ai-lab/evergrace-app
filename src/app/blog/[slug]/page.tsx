import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";

import { ArticleBody } from "@/components/article-body";
import { PostCard, postSummary } from "@/components/post-card";
import { ReadAloudHeading } from "@/components/preferences-provider";
import { PostStateBadge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Poster } from "@/components/ui/poster";
import { site } from "@/content/site";
import { postArt } from "@/lib/art";
import { getViewer } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { dayOf, formatDay, isLive, livePosts, postState } from "@/lib/journal";
import { headingsIn } from "@/lib/markdown";

type Params = { params: Promise<{ slug: string }> };

/** Drafts and scheduled posts exist only for staff. */
const getPost = cache(async (slug: string) => {
  const post = await prisma.blogPost.findUnique({ where: { slug }, include: { author: true } });
  if (!post || isLive(post)) return post;
  return (await getViewer())?.role === "ADMIN" ? post : null;
});

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const post = await getPost(slug);
  if (!post) return { title: "Post" };
  return {
    metadataBase: new URL(env.appUrl),
    title: post.title,
    description: post.excerpt,
    alternates: {
      canonical: `/blog/${post.slug}`,
      types: { "application/rss+xml": "/blog/feed.xml" },
    },
    openGraph: {
      type: "article",
      siteName: site.name,
      title: post.title,
      description: post.excerpt,
      url: `/blog/${post.slug}`,
      publishedTime: post.publishedAt?.toISOString(),
      modifiedTime: post.updatedAt.toISOString(),
      authors: post.author ? [post.author.name] : undefined,
      tags: post.tags,
      images: post.thumbnailUrl ? [post.thumbnailUrl] : undefined,
    },
  };
}

// Rendered on request: the image is built without a database.
export const dynamic = "force-dynamic";

export default async function BlogPostPage({ params }: Params) {
  const { slug } = await params;
  const post = await getPost(slug);
  if (!post) notFound();

  const live = livePosts();
  const shown = post.publishedAt && isLive(post) ? post.publishedAt : null;
  const link = { slug: true, title: true, publishedAt: true } as const;
  const [newer, older] = shown
    ? await Promise.all([
        prisma.blogPost.findFirst({
          where: { publishedAt: { ...live.publishedAt, gt: shown } },
          orderBy: { publishedAt: "asc" },
          select: link,
        }),
        prisma.blogPost.findFirst({
          where: { publishedAt: { lt: shown } },
          orderBy: { publishedAt: "desc" },
          select: link,
        }),
      ])
    : [null, null];
  const related = await prisma.blogPost.findMany({
    where: {
      ...live,
      slug: { notIn: [slug, newer?.slug, older?.slug].filter((name) => name !== undefined) },
      OR: [{ category: post.category }, { tags: { hasSome: post.tags } }],
    },
    orderBy: { publishedAt: "desc" },
    take: 2,
    select: postSummary,
  });

  const headings = headingsIn(post.body).filter((heading) => heading.depth === 2);
  const updated = shown && post.updatedAt > shown && dayOf(post.updatedAt) !== dayOf(shown);

  return (
    <main className="mx-auto max-w-[816px] px-7 pb-20 pt-14">
      <ReadAloudHeading text={post.title} />

      {shown ? null : (
        <div className="mb-6 flex flex-wrap items-center gap-3 rounded-control border-2 border-line bg-surface px-4 py-3">
          <PostStateBadge state={postState(post)} />
          <span className="flex-1 font-semibold">Only staff can see this page.</span>
          <ButtonLink variant="outline" size="sm" href={`/admin/content/blog/${post.id}`}>
            Edit
          </ButtonLink>
        </div>
      )}

      <Link
        href="/blog"
        className="mb-6 inline-flex min-h-touch items-center gap-2 py-2 font-semibold text-[1.05em] text-accent-dark"
      >
        ‹ Back to the journal
      </Link>

      <article>
        <header>
          {post.category ? (
            <Link
              href={`/blog?category=${encodeURIComponent(post.category)}`}
              className="flex min-h-touch w-fit items-center rounded-full bg-accent-soft px-4 py-2 font-semibold text-accent-dark hover:underline"
            >
              {post.category}
            </Link>
          ) : null}
          <h1 className="m-0 mb-3 mt-4 text-[2.4em] leading-tight tracking-[-0.02em]">{post.title}</h1>
          {post.excerpt ? (
            <p className="m-0 mb-4 text-[1.25em] leading-snug text-muted">{post.excerpt}</p>
          ) : null}
          <p className="m-0 mb-8 text-[1.05em] text-muted">
            {post.author ? (
              <>
                By <strong className="text-fg">{post.author.name}</strong> ·{" "}
              </>
            ) : null}
            {shown ? (
              <>
                <time dateTime={shown.toISOString()}>{formatDay(shown)}</time> ·{" "}
              </>
            ) : null}
            {post.readMinutes} min read
            {updated ? ` · Updated ${formatDay(post.updatedAt)}` : ""}
          </p>
        </header>

        <figure className="m-0 mb-9">
          <Poster
            src={post.thumbnailUrl ?? postArt(post.slug, post.category)}
            className="aspect-video rounded-[18px] border-2 border-line"
          />
          {post.coverCaption ? (
            <figcaption className="mt-2.5 text-center text-muted">{post.coverCaption}</figcaption>
          ) : null}
        </figure>

        {headings.length >= 3 ? (
          <nav
            aria-labelledby="in-this-post"
            className="mb-9 rounded-card border-2 border-line bg-surface px-6 py-5"
          >
            <h2 id="in-this-post" className="m-0 mb-1 text-[1.15em]">
              In this post
            </h2>
            <ol className="m-0 list-decimal pl-6 text-[1.05em]">
              {headings.map((heading) => (
                <li key={heading.id}>
                  <a href={`#${heading.id}`} className="inline-block py-2 text-accent-dark underline">
                    {heading.text}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
        ) : null}

        <ArticleBody markdown={post.body} />

        {post.tags.length > 0 ? (
          <ul role="list" aria-label="Tags" className="m-0 mt-10 flex list-none flex-wrap gap-2.5 p-0">
            {post.tags.map((tag) => (
              <li key={tag}>
                <Link
                  href={`/blog?tag=${encodeURIComponent(tag)}`}
                  className="inline-flex min-h-touch items-center rounded-full border-2 border-line bg-surface px-4 font-semibold text-accent-dark hover:border-accent"
                >
                  {tag}
                </Link>
              </li>
            ))}
          </ul>
        ) : null}

        {post.author ? (
          <section
            aria-label="About the author"
            className="mt-10 flex flex-wrap items-start gap-5 rounded-card border-2 border-line bg-surface p-6"
          >
            {post.author.photoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={post.author.photoUrl}
                alt=""
                className="h-20 w-20 flex-none rounded-full border-2 border-line object-cover"
              />
            ) : (
              <span
                aria-hidden
                className="flex h-20 w-20 flex-none items-center justify-center rounded-full bg-accent-soft text-[1.5em] font-bold text-accent-dark"
              >
                {post.author.initials}
              </span>
            )}
            <div className="min-w-[min(220px,100%)] flex-1">
              <div className="text-muted">Written by</div>
              <div className="font-display text-[1.3em] font-bold leading-tight">{post.author.name}</div>
              <div className="font-semibold text-accent-dark">{post.author.role}</div>
              <p className="mb-0 mt-2">{post.author.bio}</p>
            </div>
          </section>
        ) : null}
      </article>

      {newer || older ? (
        <nav aria-label="More posts" className="mt-10 grid gap-4 sm:grid-cols-2">
          {newer ? <Neighbour post={newer} label="← Newer post" /> : <span className="max-sm:hidden" />}
          {older ? <Neighbour post={older} label="Older post →" end /> : null}
        </nav>
      ) : null}

      {related.length > 0 ? (
        <section className="mt-12">
          <h2 className="m-0 mb-5 text-[1.6em]">Keep reading</h2>
          <div className="grid gap-6 sm:grid-cols-2">
            {related.map((item) => (
              <PostCard key={item.slug} post={item} level={3} />
            ))}
          </div>
        </section>
      ) : null}
    </main>
  );
}

function Neighbour({
  post,
  label,
  end,
}: {
  post: { slug: string; title: string };
  label: string;
  end?: boolean;
}) {
  return (
    <Link
      href={`/blog/${post.slug}`}
      className={`block rounded-card border-2 border-line bg-surface px-5 py-4 no-underline hover:border-accent ${end ? "sm:text-right" : ""}`}
    >
      <span className="block text-muted">{label}</span>
      <span className="font-bold text-fg">{post.title}</span>
    </Link>
  );
}
