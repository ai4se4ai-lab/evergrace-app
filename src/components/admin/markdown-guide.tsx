const EXAMPLES: [string, string][] = [
  ["Heading", "## Before you start"],
  ["Subheading", "### Seated version"],
  ["Bold, italic", "**bold** and *italic*"],
  ["Link", "[our library](/library) or [a website](https://example.com)"],
  ["Email or phone link", "[write to us](mailto:hello@example.com), [call](tel:+16045551234)"],
  ["Link to a heading", "[skip ahead](#seated-version)"],
  ["Picture with a caption", '![Two people stretching](photo.jpg "Morning class")'],
  ["Pictures side by side", "![First](one.jpg) ![Second](two.jpg)"],
  ["Bulleted list", "- First\n- Second"],
  ["Numbered list", "1. First\n2. Second"],
  ["Checklist", "- [x] Chair\n- [ ] Water"],
  ["Quote", "> Small is the point."],
  ["Boxes", "> [!TIP]\n> Also NOTE, IMPORTANT, WARNING and CAUTION."],
  ["Table", "| Exercise | Time |\n| --- | --- |\n| Circles | 1 min |"],
  ["Footnote", "Balance improves.[^1]\n\n[^1]: Where this comes from."],
];

export function MarkdownGuide() {
  return (
    <details className="mt-4 rounded-control border-2 border-line bg-bg px-5 py-3">
      <summary className="flex min-h-touch cursor-pointer items-center font-semibold">
        How to write in Markdown
      </summary>
      <dl className="m-0 mb-2 mt-2 grid gap-x-6 gap-y-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        {EXAMPLES.map(([name, example]) => (
          <div key={name} className="contents">
            <dt className="font-semibold">{name}</dt>
            <dd className="m-0 whitespace-pre-wrap break-words font-mono text-[0.92em]">{example}</dd>
          </div>
        ))}
      </dl>
      <p className="mb-2 mt-4 text-muted">
        A Markdown file can also start with its details. Open the file together with its pictures
        and they are uploaded and linked for you.
      </p>
      <pre
        tabIndex={0}
        aria-label="Example of a Markdown file"
        className="m-0 mb-2 overflow-x-auto rounded-control border-2 border-line bg-surface p-4 text-[0.92em]"
      >{`---
title: Three chair exercises
category: Balance
tags: [chair, morning]
excerpt: Gentle seated movements for before breakfast.
author: Ken Ryu
date: 2027-01-15
cover: morning.jpg
---

Most falls happen in the first hour after waking.

![Ankle circles](ankles.jpg "Ten each way")`}</pre>
    </details>
  );
}
