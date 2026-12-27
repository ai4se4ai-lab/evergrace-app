import type { ComponentProps } from "react";
import Markdown, { defaultUrlTransform } from "react-markdown";
import remarkGfm from "remark-gfm";

import { remarkJournal } from "@/lib/markdown";

type Extra = { node?: unknown };

/** Markdown as it looks on the site. HTML in it is shown as text, never run. */
export function ArticleBody({ markdown, preview }: { markdown: string; preview?: boolean }) {
  return (
    <div className="article">
      <Markdown
        remarkPlugins={[remarkGfm, remarkJournal]}
        urlTransform={(url) => (/^tel:[+\d().\s-]+$/i.test(url) ? url : defaultUrlTransform(url))}
        components={{
          a: ({ node: _node, href = "", ...props }: ComponentProps<"a"> & Extra) => (
            <a
              href={href}
              {...(/^https?:/i.test(href) ? { rel: "noopener noreferrer" } : {})}
              // Following a link must not close the editor.
              {...(preview && !href.startsWith("#") ? { target: "_blank" } : {})}
              {...props}
            />
          ),
          // An address that is not allowed arrives here empty.
          img: ({ node: _node, src, alt = "", ...props }: ComponentProps<"img"> & Extra) =>
            src ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={src} alt={alt} loading="lazy" {...props} />
            ) : (
              alt
            ),
          // Only checklists make these.
          input: ({ node: _node, ...props }: ComponentProps<"input"> & Extra) => (
            <input {...props} aria-label={props.checked ? "Done" : "Not done"} />
          ),
          // Focusable, so that a wide one can be scrolled with the keyboard.
          table: ({ node: _node, ...props }: ComponentProps<"table"> & Extra) => (
            <div className="article-scroll" role="region" aria-label="Table" tabIndex={0}>
              <table {...props} />
            </div>
          ),
          pre: ({ node: _node, ...props }: ComponentProps<"pre"> & Extra) => (
            <pre tabIndex={0} {...props} />
          ),
        }}
      >
        {markdown}
      </Markdown>
    </div>
  );
}
