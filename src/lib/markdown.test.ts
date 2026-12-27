import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ArticleBody } from "@/components/article-body";
import { headingsIn, inspect, isLocalFile, replacePicture } from "./markdown";

const html = (markdown: string) => renderToStaticMarkup(createElement(ArticleBody, { markdown }));

describe("what Markdown turns into", () => {
  it("never runs HTML or script links", () => {
    const out = html('<script>alert(1)</script>\n\n<img src=x onerror="alert(1)">\n\n[a](javascript:alert(1)) ![b](data:text/html,x)');
    expect(out).not.toMatch(/<script|<img|javascript:|data:/);
    expect(out).toContain("&lt;script&gt;");
  });

  it("hides comments, and keeps phone and email links", () => {
    expect(html("One <!-- note --> two\n\n<!-- todo -->")).not.toContain("--");
    expect(html("[call](tel:+16045551234) [write](mailto:a@example.com)")).toMatch(/tel:\+16045551234.*mailto:a@example\.com/);
  });

  it("makes figures, captions and galleries", () => {
    expect(html('![A chair](/a.png "By the window")')).toMatch(
      /<figure><img src="\/a.png" alt="A chair" loading="lazy"\/><figcaption>By the window<\/figcaption><\/figure>/,
    );
    expect(html("![A](/a.png) ![B](/b.png)")).toMatch(/class="gallery"><figure>.*<figure>/);
    expect(html("Text ![A](/a.png) here")).toMatch(/^<div class="article"><p>Text <img/);
  });

  it("makes boxes, and leaves unknown ones as quotes", () => {
    expect(html("> [!tip]\n> Sit **tall**.")).toMatch(/role="note" class="callout callout-tip">\s*<p class="callout-title">Tip<\/p>\s*<p>Sit <strong>tall/);
    expect(html("> [!NOTE]\n>\n> - one")).toMatch(/callout-note.*<ul>/s);
    expect(html("> [!constructor]\n> x")).toContain("<blockquote>");
  });

  it("renders tables, checklists and footnotes", () => {
    const out = html("| a | b |\n|---|--:|\n| 1 | 2 |\n\n- [x] done\n\nSo.[^1]\n\n[^1]: Source.");
    expect(out).toMatch(/<table>/);
    expect(out).toMatch(/type="checkbox"/);
    expect(out).toMatch(/Source\./);
  });
});

describe("headings", () => {
  it("start at level 2, with unique addresses that links can use", () => {
    const text = "# One\n\n## Same\n\n## Same\n\n[go](#same-1)";
    expect(headingsIn(text)).toEqual([
      { id: "section-one", text: "One", depth: 2 },
      { id: "section-same", text: "Same", depth: 3 },
      { id: "section-same-1", text: "Same", depth: 3 },
    ]);
    expect(html(text)).toMatch(/<h3 id="section-same-1">.*href="#section-same-1"/s);
    expect(headingsIn("### Only")).toMatchObject([{ depth: 2 }]);
    expect(headingsIn("`# not one`")).toEqual([]);
  });
});

describe("pictures from the author's computer", () => {
  it("are told apart from pictures on the web", () => {
    expect(["a.png", "./x/a.png", "../a.png"].every(isLocalFile)).toBe(true);
    expect(["", "/api/images/a.png", "https://x.test/a.png", "//x.test/a.png"].some(isLocalFile)).toBe(false);
  });

  it("are counted, with those lacking a description", () => {
    expect(inspect("Hi there ![](img/a%20b.png) ![Describe this picture](/c.png) ![ok][r]\n\n[r]: d.jpg")).toEqual({
      words: 2, undescribed: 2, localPictures: ["a b.png", "d.jpg"],
    });
  });

  it("are replaced wherever used, and nowhere else", () => {
    const text = 'a.png ![a.png](img/a.png "a.png")\n\n`![x](a.png)`\n\n![y](<a.png>) ![z][r] ![k](ba.png)\n\n[r]: ./A.png';
    expect(replacePicture(text, "a.png", "/n")).toBe(
      'a.png ![a.png](/n "a.png")\n\n`![x](a.png)`\n\n![y](/n) ![z][r] ![k](ba.png)\n\n[r]: /n',
    );
  });
});
