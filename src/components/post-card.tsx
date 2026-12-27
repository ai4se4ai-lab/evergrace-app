import Link from "next/link";

import { Poster } from "@/components/ui/poster";
import { postArt } from "@/lib/art";
import { formatDay } from "@/lib/journal";

export type PostSummary = {
  slug: string;
  title: string;
  category: string;
  excerpt: string;
  thumbnailUrl: string | null;
  publishedAt: Date | null;
  readMinutes: number;
};

export const postSummary = {
  slug: true, title: true, category: true, excerpt: true, thumbnailUrl: true, publishedAt: true, readMinutes: true,
} as const;

export function PostCard({ post, level = 2 }: { post: PostSummary; level?: 2 | 3 }) {
  const Heading = `h${level}` as const;
  return (
    <article className="flex flex-col overflow-hidden rounded-[18px] border-2 border-line bg-surface transition-transform hover:-translate-y-[3px] hover:border-accent">
      <Poster src={post.thumbnailUrl ?? postArt(post.slug, post.category)} className="h-[190px]">
        <span className="absolute left-3 top-3 rounded-full bg-accent px-3 py-[5px] text-[0.85em] font-semibold text-onaccent">
          {post.category}
        </span>
      </Poster>
      <div className="flex flex-1 flex-col gap-3 px-6 pb-[26px] pt-[22px]">
        <div className="text-[0.95em] text-muted">
          {post.publishedAt ? `${formatDay(post.publishedAt)} · ` : ""}
          {post.readMinutes} min read
        </div>
        <Heading className="m-0 text-[1.3em] leading-tight">
          <Link href={`/blog/${post.slug}`} className="text-fg no-underline hover:underline">
            {post.title}
          </Link>
        </Heading>
        <p className="m-0 text-[1.08em] text-muted">{post.excerpt}</p>
        <Link href={`/blog/${post.slug}`} className="mt-auto font-bold text-[1.05em] text-accent-dark">
          Read more<span className="sr-only"> of {post.title}</span> →
        </Link>
      </div>
    </article>
  );
}
