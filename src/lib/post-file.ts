import { parse, stringify } from "yaml";

/**
 * A journal post as a Markdown file: its details between `---` lines, then the
 * text. Files from other blogs name things differently, so common names for the
 * same detail are understood too.
 */
export type PostDetails = {
  title: string;
  slug: string;
  category: string;
  tags: string[];
  excerpt: string;
  author: string;
  date: string;
  cover: string;
  coverCaption: string;
};

const NAMES: Record<keyof PostDetails, string[]> = {
  title: ["title"],
  slug: ["slug"],
  category: ["category", "categories"],
  tags: ["tags", "tag", "keywords"],
  excerpt: ["excerpt", "description", "summary", "subtitle"],
  author: ["author", "authors"],
  date: ["date", "publishedAt", "pubDate"],
  cover: ["cover", "image", "thumbnail", "coverImage"],
  coverCaption: ["coverCaption", "caption"],
};

export class PostFileError extends Error {}

const list = (value: unknown): string[] =>
  (Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : [])
    .map((item) => String(item).trim())
    .filter(Boolean);

const text = (value: unknown): string =>
  Array.isArray(value)
    ? text(value[0])
    : ["string", "number"].includes(typeof value)
      ? String(value).trim()
      : "";

/** Only the details the file mentions are returned. */
export function readPostFile(source: string): { details: Partial<PostDetails>; body: string } {
  const file = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const match = /^---[ \t]*\n([\s\S]*?)(?:^|\n)---[ \t]*(?:\n|$)/.exec(file);
  let body = match ? file.slice(match[0].length) : file;
  const details: Partial<PostDetails> = {};

  if (match) {
    let data: unknown;
    try {
      data = parse(match[1]);
    } catch {
      throw new PostFileError(
        "The details at the top of the file (between the --- lines) could not be read. Put quotes around any value that contains a colon.",
      );
    }
    if (data && typeof data === "object") {
      const given = data as Record<string, unknown>;
      for (const key of Object.keys(NAMES) as (keyof PostDetails)[]) {
        const name = NAMES[key].find((option) => given[option] != null);
        if (!name) continue;
        if (key === "tags") details.tags = list(given[name]);
        else details[key] = text(given[name]);
      }
      if (details.date !== undefined) {
        details.date = /^\d{4}-\d{2}-\d{2}/.exec(details.date)?.[0] ?? "";
      }
    }
  }

  // Many files start with the title as a heading; the page already shows it.
  const heading = /^\s*#[ \t]+(.+?)[ \t]*#*[ \t]*(?:\n|$)/.exec(body);
  if (heading && (!details.title || details.title === heading[1])) {
    details.title = heading[1];
    body = body.slice(heading[0].length);
  }
  return { details, body: body.trim() };
}

export function writePostFile(details: PostDetails, body: string): string {
  const filled = Object.fromEntries(
    Object.entries(details).filter(([, value]) => value.length > 0),
  );
  return `---\n${stringify(filled, { lineWidth: 0 })}---\n\n${body.trim()}\n`;
}
