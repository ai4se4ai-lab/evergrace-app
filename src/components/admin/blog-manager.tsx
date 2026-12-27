"use client";

import Link from "next/link";
import { useState } from "react";

import { deleteBlogPost } from "@/actions/admin-content";
import { ConfirmButton } from "@/components/admin/confirm-button";
import { useDataRefresh } from "@/components/admin/use-data-refresh";
import { PlusIcon } from "@/components/icons";
import { PostStateBadge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { formatDay, type PostState } from "@/lib/journal";

export type PostRow = {
  id: string;
  title: string;
  slug: string;
  category: string;
  excerpt: string;
  readMinutes: number;
  publishedAt: Date | null;
  state: PostState;
};

/** Every post of The Steady Path Journal. Writing happens on a page of its own. */
export function BlogManager({ posts }: { posts: PostRow[] }) {
  const refresh = useDataRefresh();
  const [message, setMessage] = useState<string | null>(null);

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="m-0 mb-1 text-[1.4em]">Journal posts</h2>
          <p className="m-0 max-w-[56ch] text-muted">
            Written in Markdown and shown at <code>/blog</code>. Write here, or bring a{" "}
            <code>.md</code> file with its pictures.
          </p>
        </div>
        <ButtonLink size="sm" href="/admin/content/blog/new">
          <PlusIcon /> New post
        </ButtonLink>
      </div>

      {message ? (
        <p
          className="mb-4 rounded-control border-2 border-line bg-bg px-4 py-3 font-semibold"
          role="status"
        >
          {message}
        </p>
      ) : null}

      <ul role="list" className="m-0 flex list-none flex-col gap-3 p-0">
        {posts.length === 0 ? (
          <li className="text-muted">No posts yet.</li>
        ) : (
          posts.map((post) => (
            <li
              key={post.id}
              className="flex flex-wrap items-start gap-4 rounded-card border-2 border-line bg-bg px-5 py-4"
            >
              <div className="min-w-[min(240px,100%)] flex-1">
                <div className="flex flex-wrap items-baseline gap-3">
                  <PostStateBadge state={post.state} />
                  <span className="text-[0.92em] text-muted">
                    {[
                      post.category,
                      post.publishedAt ? formatDay(post.publishedAt, "short") : null,
                      `${post.readMinutes} min read`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </div>
                <div className="mt-1.5 text-[1.15em] font-bold">{post.title}</div>
                <p className="m-0 mt-1 text-muted">{post.excerpt}</p>
              </div>

              <div className="flex flex-wrap gap-2">
                <Link
                  href={`/blog/${post.slug}`}
                  target="_blank"
                  rel="noopener"
                  className="min-h-touch px-2 py-2.5 font-bold text-accent-dark underline"
                >
                  View<span className="sr-only"> {post.title}</span>
                </Link>
                <ButtonLink variant="outline" size="sm" href={`/admin/content/blog/${post.id}`}>
                  Edit<span className="sr-only"> {post.title}</span>
                </ButtonLink>
                <ConfirmButton
                  label="Delete"
                  title={`Delete “${post.title}”?`}
                  description="The post and its public URL go away immediately. This cannot be undone."
                  onConfirm={async () => {
                    const result = await deleteBlogPost(post.id);
                    setMessage(result.message ?? null);
                    if (result.ok) refresh();
                    return result;
                  }}
                />
              </div>
            </li>
          ))
        )}
      </ul>
    </div>
  );
}
