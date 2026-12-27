import type { Definition, Image, Nodes, Parent, Root, RootContent } from "mdast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";

import { slugify } from "./domain";

/**
 * How journal posts are read: GitHub's Markdown, and
 *
 *   ![what it shows](picture.jpg "Caption")   a picture with a caption
 *   > [!TIP]                                  a call-out box
 *
 * The public page, the editor's preview and the checks made when saving all use
 * this file, so they always agree.
 */

export const CALLOUTS = {
  NOTE: "Note",
  TIP: "Tip",
  IMPORTANT: "Important",
  WARNING: "Warning",
  CAUTION: "Caution",
} as const;

/** What the editor writes as a description until someone replaces it. */
export const PICTURE_PLACEHOLDER = "Describe this picture";

const WORDS_PER_MINUTE = 200;

export type Heading = { id: string; text: string; depth: number };

const parse = (markdown: string): Root =>
  unified().use(remarkParse).use(remarkGfm).parse(markdown) as Root;

function visit(node: Nodes, see: (node: Nodes, parent?: Parent) => void, parent?: Parent) {
  see(node, parent);
  if ("children" in node) for (const child of [...node.children]) visit(child, see, node);
}

function textOf(node: Nodes): string {
  if (node.type === "text" || node.type === "inlineCode" || node.type === "code") return node.value;
  if (node.type === "break") return " ";
  if (!("children" in node)) return "";
  const between = ["root", "blockquote", "list", "listItem", "table", "tableRow"].includes(node.type);
  return node.children.map((child) => textOf(child)).join(between ? " " : "");
}

/**
 * Gives every heading an address, and makes the largest one used an <h2>, since
 * the page's <h1> is the title. The prefix keeps a heading called "Title" apart
 * from the editor's own field of that name.
 */
function nameHeadings(tree: Root): Heading[] {
  const found: Heading[] = [];
  const nodes: Extract<Nodes, { type: "heading" }>[] = [];
  visit(tree, (node) => {
    if (node.type === "heading") nodes.push(node);
  });
  const lift = 2 - Math.min(...nodes.map((node) => node.depth), 6);
  const used = new Set<string>();
  for (const node of nodes) {
    const text = textOf(node).trim();
    const base = slugify(text) || "part";
    let name = base;
    for (let n = 1; used.has(name); n += 1) name = `${base}-${n}`;
    used.add(name);
    node.depth = Math.min(6, node.depth + lift) as typeof node.depth;
    node.data = { ...node.data, hProperties: { id: `section-${name}` } };
    found.push({ id: `section-${name}`, text, depth: node.depth });
  }
  return found;
}

const paragraph = (value: string, data: object): RootContent => ({
  type: "paragraph",
  children: [{ type: "text", value }],
  data,
});

/** The transforms on top of GitHub's Markdown. Used with `remarkPlugins`. */
export function remarkJournal() {
  return (tree: Root) => {
    const ids = new Set(nameHeadings(tree).map((heading) => heading.id));

    visit(tree, (node, parent) => {
      // Notes authors leave for themselves. Other HTML is shown as typed, never run.
      if (node.type === "html" && parent && /^\s*<!--[\s\S]*-->\s*$/.test(node.value)) {
        parent.children = parent.children.filter((child) => child !== node);
      }

      if (node.type === "link" && node.url.startsWith("#")) {
        const id = `section-${node.url.slice(1).toLowerCase()}`;
        if (ids.has(id)) node.url = `#${id}`;
      }

      if (node.type === "blockquote") {
        const first = node.children[0];
        const opening = first?.type === "paragraph" ? first.children[0] : undefined;
        const match = opening?.type === "text" && /^\[!(\w+)\][ \t]*(?:\n|$)/.exec(opening.value);
        const kind = match && (match[1].toUpperCase() as keyof typeof CALLOUTS);
        if (match && kind && first?.type === "paragraph" && opening?.type === "text" && Object.hasOwn(CALLOUTS, kind)) {
          opening.value = opening.value.slice(match[0].length);
          if (!opening.value) first.children.shift();
          if (first.children.length === 0) node.children.shift();
          node.children.unshift(
            paragraph(CALLOUTS[kind], { hProperties: { className: ["callout-title"] } }) as (typeof node.children)[number],
          );
          node.data = {
            hName: "div",
            hProperties: { role: "note", className: ["callout", `callout-${kind.toLowerCase()}`] },
          };
        }
      }

      // Pictures on their own line become figures; several together, a row.
      if (node.type === "paragraph") {
        const pictures = node.children.filter((child): child is Image => child.type === "image");
        const alone = node.children.every(
          (child) => child.type === "image" || child.type === "break" || (child.type === "text" && !child.value.trim()),
        );
        if (pictures.length === 0 || !alone) return;
        const figures = pictures.map((picture) => {
          const caption = picture.title;
          picture.title = null;
          return {
            type: "paragraph",
            data: { hName: "figure" },
            children: [
              picture,
              ...(caption ? [paragraph(caption, { hName: "figcaption" })] : []),
            ],
          };
        });
        if (figures.length === 1) {
          node.data = figures[0].data;
          node.children = figures[0].children as typeof node.children;
        } else {
          node.data = { hName: "div", hProperties: { className: ["gallery"] } };
          node.children = figures as unknown as typeof node.children;
        }
      }
    });
  };
}

export const headingsIn = (markdown: string): Heading[] => nameHeadings(parse(markdown));

/** A picture on the author's computer rather than on the web. */
export const isLocalFile = (url: string): boolean =>
  Boolean(url) && !/^([a-z][a-z0-9+.-]*:|\/|#)/i.test(url);

export function fileName(url: string): string {
  const path = url.split(/[?#]/)[0].split(/[\\/]/).pop() ?? "";
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

/** Addresses of pictures, including those written as `![x][name]`. */
function picturesIn(tree: Root): (Image | Definition)[] {
  const referenced = new Set<string>();
  visit(tree, (node) => {
    if (node.type === "imageReference") referenced.add(node.identifier);
  });
  const found: (Image | Definition)[] = [];
  visit(tree, (node) => {
    if (node.type === "image" || (node.type === "definition" && referenced.has(node.identifier))) {
      found.push(node);
    }
  });
  return found;
}

/** What the editor tells the author, and what is checked again when publishing. */
export function inspect(markdown: string) {
  const tree = parse(markdown);
  let undescribed = 0;
  visit(tree, (node) => {
    if (node.type !== "image" && node.type !== "imageReference") return;
    const alt = node.alt?.trim();
    if (!alt || alt === PICTURE_PLACEHOLDER) undescribed += 1;
  });
  const localPictures = picturesIn(tree).map((node) => node.url).filter(isLocalFile).map(fileName);
  return {
    words: textOf(tree).split(/\s+/).filter(Boolean).length,
    undescribed,
    localPictures: [...new Set(localPictures)],
  };
}

export const readingMinutes = (words: number): number => Math.max(1, Math.round(words / WORDS_PER_MINUTE));

/** Points every use of a file on the author's computer at its uploaded copy. */
export function replacePicture(markdown: string, name: string, url: string): string {
  let result = markdown;
  const uses = picturesIn(parse(markdown)).filter(
    (node) => isLocalFile(node.url) && fileName(node.url).toLowerCase() === name.toLowerCase(),
  );
  // From the end, so that earlier positions stay right.
  uses.sort((a, b) => b.position!.start.offset! - a.position!.start.offset!);
  for (const node of uses) {
    const [start, end] = [node.position!.start.offset!, node.position!.end.offset!];
    const source = result.slice(start, end);
    const addressAt = source.indexOf(node.type === "image" ? "](" : "]:") + 2;
    const at = source.indexOf(node.url, addressAt);
    if (at < 0) continue;
    const wrapped = source[at - 1] === "<" && source[at + node.url.length] === ">";
    const from = wrapped ? at - 1 : at;
    const to = at + node.url.length + (wrapped ? 1 : 0);
    result = result.slice(0, start) + source.slice(0, from) + url + source.slice(to) + result.slice(end);
  }
  return result;
}
