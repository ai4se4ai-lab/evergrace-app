import { site } from "@/content/site";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { livePosts } from "@/lib/journal";

export const dynamic = "force-dynamic";

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" };
const escape = (value: string) =>
  value
    // Characters XML does not allow at all, which would break the whole feed.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
    .replace(/[&<>"']/g, (character) => ESCAPES[character]);

/** The newest posts, for feed readers. */
export async function GET() {
  const posts = await prisma.blogPost.findMany({
    where: livePosts(),
    orderBy: { publishedAt: "desc" },
    take: 30,
  });
  const base = env.appUrl.replace(/\/+$/, "");

  const items = posts.map((post) => {
    const url = escape(`${base}/blog/${post.slug}`);
    return `    <item>
      <title>${escape(post.title)}</title>
      <link>${url}</link>
      <guid>${url}</guid>
      <pubDate>${post.publishedAt!.toUTCString()}</pubDate>
      <description>${escape(post.excerpt)}</description>
${[post.category, ...post.tags].map((name) => `      <category>${escape(name)}</category>`).join("\n")}
    </item>`;
  });

  const feed = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escape(site.journal)}</title>
    <link>${escape(base)}/blog</link>
    <atom:link href="${escape(base)}/blog/feed.xml" rel="self" type="application/rss+xml"/>
    <description>Stories, tips and gentle guidance.</description>
    <language>en</language>
${items.join("\n")}
  </channel>
</rss>
`;
  return new Response(feed, { headers: { "Content-Type": "application/rss+xml; charset=utf-8" } });
}
