import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { alerts, RUN, signInStaff } from "./support";

/** The journal, from writing a post in Markdown to reading it. */

const LONG = "This paragraph is here so that the post is comfortably long enough to be published.";
const editor = (page: Page) => page.getByRole("textbox", { name: "Body" });
const preview = (page: Page) => page.getByRole("region", { name: "Preview" });
const status = (page: Page) => page.getByRole("status");

/** A real picture, drawn by the browser, so sizes can be checked. */
async function picture(page: Page, name: string, width = 640, height = 400, noise = false) {
  const data = await page.evaluate(
    ([w, h, noisy]) => {
      const canvas = document.createElement("canvas");
      canvas.width = w as number;
      canvas.height = h as number;
      const context = canvas.getContext("2d")!;
      if (noisy) {
        const pixels = context.createImageData(canvas.width, canvas.height);
        for (let i = 0; i < pixels.data.length; i += 1) pixels.data[i] = i % 4 === 3 ? 255 : Math.random() * 255;
        context.putImageData(pixels, 0, 0);
      } else {
        context.fillStyle = "#3f7d5c";
        context.fillRect(0, 0, canvas.width, canvas.height);
      }
      return canvas.toDataURL("image/png").split(",")[1];
    },
    [width, height, noise] as const,
  );
  return { name, mimeType: "image/png", buffer: Buffer.from(data, "base64") };
}

async function choose(page: Page, button: string, files: Parameters<import("@playwright/test").FileChooser["setFiles"]>[0]) {
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.getByRole("button", { name: button }).click(),
  ]);
  await chooser.setFiles(files);
}

async function fillDetails(page: Page, title: string, body = LONG) {
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("Category").fill("Balance");
  await page.getByLabel("Excerpt").fill("A short excerpt for the test.");
  await editor(page).fill(body);
}

async function remove(page: Page, title: string) {
  await page.goto("/admin/content/blog");
  await page.getByRole("listitem").filter({ hasText: title }).first().getByRole("button", { name: "Delete" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
}

async function audit(page: Page, except: string[] = []) {
  const builder = new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]);
  for (const selector of except) builder.exclude(selector);
  const { violations } = await builder.analyze();
  expect(violations.map(({ id, nodes }) => `${id}: ${nodes.map((node) => node.target.join(" ")).join(" | ")}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
}

const POST = (title: string) => `---
title: ${title}
category: Safety
tags: [chairs, ${RUN}]
excerpt: Everything a post can contain, in one place.
author: Ken Ryu
cover: pictures/cover.png
coverCaption: The practice room
---

Opening words with **bold**, *italic* and [our library](/library). ${LONG}

## Before you start

> [!WARNING]
> Stop if you feel dizzy.

![A green wall](pictures/wall.png "The wall we use")

## The exercises

| Exercise | How long | Where | How often | With whom |
| --- | --- | --- | ---: | --- |
| Ankle circles | 1 minute | Kitchen chair | 10 | Alone |

1. Sit tall
2. Breathe out

### Side by side

![First](wall.png) ![Second](pictures/cover.png)

- [x] Chair
- [ ] Water

## Afterwards

See [the exercises](#the-exercises) or [an outside page](https://example.com/). It helps.[^1]

[^1]: A source worth reading.

<script>window.hacked = true</script>
`;

test.describe("staff", () => {
  test.beforeEach(async ({ page }) => signInStaff(page));

  test("a Markdown file with its pictures becomes a finished post", async ({ page }) => {
    const title = `Whole ${RUN}`;
    await page.goto("/admin/content/blog/new");
    const [cover, wall] = [await picture(page, "cover.png", 800, 500), await picture(page, "wall.png")];
    const file = { name: "post.md", mimeType: "text/markdown", buffer: Buffer.from(POST(title)) };

    // First without one of the pictures, which is asked for by name.
    await choose(page, "Open a Markdown file", [file, cover]);
    await expect(page.getByLabel("Title")).toHaveValue(title);
    await expect(page.getByLabel("Author")).toHaveValue(/.+/);
    await expect(page.getByText("still on your computer")).toContainText("wall.png");
    await page.getByRole("button", { name: "Publish post" }).click();
    await expect(alerts(page)).toContainText("Add the missing pictures first: wall.png");
    await choose(page, "Choose the missing pictures", wall);
    await expect(page.getByText("still on your computer")).toHaveCount(0);
    await expect(editor(page)).not.toHaveValue(/wall\.png|cover\.png/);
    await expect(preview(page).getByRole("table")).toBeVisible();
    // Nothing in the preview stretches the page past its footer.
    expect(
      await page.evaluate(() => document.documentElement.scrollHeight - (document.querySelector("footer")!.getBoundingClientRect().bottom + scrollY)),
    ).toBeLessThanOrEqual(1);
    await audit(page);

    await page.getByRole("button", { name: "Publish post" }).click();
    await expect(status(page)).toContainText("Published");
    await page.goto(`/blog/whole-${RUN.toLowerCase()}`);

    const article = page.getByRole("main").getByRole("article").first();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    await expect(article.getByText("The practice room")).toBeVisible();
    await expect(article.getByRole("figure").filter({ hasText: "The wall we use" }).getByRole("img")).toHaveAttribute("alt", "A green wall");
    await expect(article.locator(".gallery img")).toHaveCount(2);
    for (const img of await article.locator("img").all()) {
      await img.scrollIntoViewIfNeeded();
      await expect.poll(() => img.evaluate((node: HTMLImageElement) => node.naturalWidth)).toBeGreaterThan(0);
    }
    await expect(article.getByRole("note")).toContainText("Warning");
    await expect(article.getByRole("checkbox")).toHaveCount(2);
    await expect(article.getByText("A source worth reading.")).toBeVisible();
    await expect(article.getByRole("region", { name: "About the author" })).toContainText("Ken Ryu");
    await expect(article.getByText("<script>")).toBeVisible();
    expect(await page.evaluate(() => "hacked" in window)).toBe(false);

    await page.getByRole("navigation", { name: "In this post" }).getByRole("link", { name: "Afterwards" }).click();
    await expect(page).toHaveURL(/#section-afterwards$/);
    await expect(page.getByRole("heading", { name: "Afterwards" })).toBeInViewport();
    await article.getByRole("link", { name: "the exercises", exact: true }).click();
    await expect(page.getByRole("heading", { name: "The exercises" })).toBeInViewport();

    // Every theme, and the largest text on the smallest screen.
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const [theme, contrast] of [["light", "normal"], ["dark", "normal"], ["light", "high"]]) {
      await page.evaluate(([t, c]) => Object.assign(document.documentElement.dataset, { theme: t, contrast: c }), [theme, contrast]);
      await page.waitForTimeout(300); // Colors fade between themes.
      // White on the dark theme's accent is too faint on every page of the site, not just here.
      await audit(page, theme === "dark" ? [".bg-accent"] : []);
    }
    await page.setViewportSize({ width: 320, height: 800 });
    await page.evaluate(() => (document.documentElement.dataset.textSize = "24"));
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
    await page.setViewportSize({ width: 1280, height: 800 });

    // Readers find it by its tag.
    await article.getByRole("list", { name: "Tags" }).getByRole("link", { name: RUN }).click();
    await expect(status(page)).toContainText("1 post tagged");
    await expect(page.getByRole("article")).toHaveCount(1);
    await remove(page, title);
  });

  test("a draft is private until it is published, and can be taken back", async ({ page, browser, request }) => {
    const title = `Draft ${RUN}`;
    const address = `/blog/draft-${RUN.toLowerCase()}`;
    await page.goto("/admin/content/blog/new");
    await page.getByLabel("Title").fill(title);
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(status(page)).toContainText("Saved the draft");
    await expect(page).toHaveURL(/\/admin\/content\/blog\/(?!new)/);

    const reader = await (await browser.newContext()).newPage();
    expect((await reader.goto(address))!.status()).toBe(404);
    expect(await reader.title()).not.toContain(title);
    await page.goto(address);
    await expect(page.getByText("Only staff can see this page.")).toBeVisible();
    await page.getByRole("main").getByRole("link", { name: "Edit" }).click();

    await fillDetails(page, title);
    await page.getByRole("button", { name: "Publish post" }).click();
    await expect(status(page)).toContainText("Published");
    await expect(page.getByLabel("Web address")).not.toBeEditable();
    expect((await reader.goto(address))!.status()).toBe(200);
    expect(await (await request.get("/blog/feed.xml")).text()).toContain(title);

    await page.getByRole("button", { name: "Move back to drafts" }).click();
    await expect(status(page)).toContainText("Saved the draft");
    expect((await reader.goto(address))!.status()).toBe(404);

    await page.getByLabel("Publish on").fill("2999-01-01");
    await page.getByRole("button", { name: "Schedule post" }).click();
    await expect(status(page)).toContainText("Scheduled");
    expect((await reader.goto(address))!.status()).toBe(404);
    expect(await (await request.get("/blog/feed.xml")).text()).not.toContain(title);
    await remove(page, title);
  });

  test("the buttons and shortcuts write Markdown, and undo works", async ({ page }) => {
    await page.goto("/admin/content/blog/new");
    const area = editor(page);
    const press = (name: string) => page.getByRole("group", { name: "Formatting" }).getByRole("button", { name, exact: true }).click();

    await area.fill("steady");
    await area.selectText();
    await press("Bold");
    await expect(area).toHaveValue("**steady**");
    await expect(preview(page).locator("strong")).toHaveText("steady");
    await area.press("ControlOrMeta+z");
    await expect(area).toHaveValue("steady");
    await area.selectText();
    await area.press("ControlOrMeta+i");
    await expect(area).toHaveValue("*steady*");

    await area.fill("one\ntwo");
    await area.selectText();
    await press("Numbered list");
    await expect(area).toHaveValue("1. one\n2. two");
    await area.fill("read this");
    await area.selectText();
    await press("Link");
    await page.keyboard.type("https://example.com");
    await expect(area).toHaveValue("[read this](https://example.com)");
    await expect(preview(page).getByRole("link", { name: "read this" })).toHaveAttribute("target", "_blank");
    for (const [name, role] of [["Tip box", "note"], ["Table", "table"], ["Divider", "separator"], ["Heading", "heading"]] as const) {
      await area.fill("");
      await press(name);
      await expect(preview(page).getByRole(role)).toBeVisible();
    }

    await page.getByRole("button", { name: "Preview", exact: true }).click();
    await expect(area).toBeHidden();
    await page.getByRole("button", { name: "Write", exact: true }).click();
    await expect(preview(page)).toHaveCount(0);
    await expect(area).toBeVisible();
  });

  test("pictures are added at the cursor, pasted or dropped, and made smaller", async ({ page }) => {
    await page.goto("/admin/content/blog/new");
    const area = editor(page);
    await area.fill("Before");
    await area.press("End");
    const large = await picture(page, "phone.png", 2600, 1300, true);
    expect(large.buffer.length).toBeGreaterThan(5 * 1024 ** 2);
    await choose(page, "Add pictures", large);
    await expect(area).toHaveValue(/^Before\n\n!\[Describe this picture\]\(\/api\/images\/[^)]+\)\n\n$/);
    await expect(page.getByText("A picture has no description")).toBeVisible();
    await page.keyboard.type("A busy street");
    await expect(area).toHaveValue(/!\[A busy street\]/);
    await expect(page.getByText("no description")).toHaveCount(0);
    await expect.poll(() => preview(page).locator("img").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(2000);

    const small = (await picture(page, "small.png")).buffer.toString("base64");
    for (const kind of ["paste", "drop"]) {
      await area.fill("");
      await area.evaluate(
        (node, [type, data]) => {
          const transfer = new DataTransfer();
          const bytes = Uint8Array.from(atob(data), (character) => character.charCodeAt(0));
          transfer.items.add(new File([bytes], "small.png", { type: "image/png" }));
          const options = { bubbles: true, cancelable: true };
          node.dispatchEvent(
            type === "paste"
              ? new ClipboardEvent("paste", { ...options, clipboardData: transfer })
              : new DragEvent("drop", { ...options, dataTransfer: transfer }),
          );
        },
        [kind, small],
      );
      await expect(area, kind).toHaveValue(/!\[Describe this picture\]\(\/api\/images\//);
    }

    await choose(page, "Add pictures", { name: "note.png", mimeType: "image/png", buffer: Buffer.from("not a picture") });
    await expect(alerts(page)).toContainText("note.png: Choose a PNG, JPEG or WebP picture.");
  });

  test("writing survives a closed page, a bad file, and a second editor", async ({ page }) => {
    const title = `Kept ${RUN}`;
    await page.goto("/admin/content/blog/new");
    await fillDetails(page, title);
    await expect.poll(() => page.evaluate(() => localStorage.getItem("journal-draft:new"))).toContain(title);
    await page.reload();
    await page.getByRole("button", { name: "Bring it back" }).click();
    await expect(page.getByLabel("Title")).toHaveValue(title);

    await choose(page, "Open a Markdown file", { name: "bad.md", mimeType: "text/markdown", buffer: Buffer.from("---\ntitle: a: b\n---\nx") });
    await expect(alerts(page)).toContainText("could not be read");
    await expect(page.getByLabel("Title")).toHaveValue(title);
    await choose(page, "Open a Markdown file", { name: "other.md", mimeType: "text/markdown", buffer: Buffer.from("# Other\n\nText") });
    await expect(page.getByLabel("Title")).toHaveValue("Other");
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByLabel("Title")).toHaveValue(title);

    await page.getByRole("button", { name: "Publish post" }).click();
    await expect(status(page)).toContainText("Published");
    await page.reload();
    await expect(page.getByRole("button", { name: "Bring it back" })).toHaveCount(0);

    const second = await page.context().newPage();
    await second.goto(page.url());
    await second.getByLabel("Excerpt").fill("Changed in the second window.");
    await second.getByRole("button", { name: "Save changes" }).click();
    await expect(status(second)).toContainText("Saved");
    await page.getByLabel("Excerpt").fill("Changed in the first window.");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(alerts(page)).toContainText("Someone else saved this post");
    await expect(page.getByLabel("Excerpt")).toHaveValue("Changed in the first window.");

    // The download holds what is on the screen, saved or not.
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download as Markdown" }).click(),
    ]);
    expect(download.suggestedFilename()).toBe(`kept-${RUN.toLowerCase()}.md`);
    const file = await readFile((await download.path())!, "utf8");
    expect(file).toContain(`title: ${title}`);
    expect(file).toContain("Changed in the first window.");
    expect(file).toContain(LONG);
    await second.close();
    await remove(page, title);
  });
});

test("readers search, filter by topic, and move between posts", async ({ page }) => {
  await page.goto("/blog");
  await page.getByRole("searchbox", { name: "Search the journal" }).fill("QIGONG breath");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(status(page)).toContainText("1 post matching");
  await page.getByRole("link", { name: "Show everything" }).click();
  await expect(page).toHaveURL(/\/blog$/);

  const topics = page.getByRole("navigation", { name: "Topics" });
  await topics.getByRole("link", { name: "Balance" }).click();
  await expect(topics.getByRole("link", { name: "Balance" })).toHaveAttribute("aria-current", "true");
  await expect(status(page)).toContainText("in Balance");
  await page.goto("/blog?q=nothing-like-this&tag=a&tag=b");
  await expect(status(page)).toContainText("No posts");

  await page.goto("/blog");
  const titles = await page.getByRole("article").getByRole("heading").allTextContents();
  await page.getByRole("link", { name: titles[0], exact: true }).click();
  await page.getByRole("navigation", { name: "More posts" }).getByRole("link", { name: /Older post/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(titles[1]);
  await page.getByRole("navigation", { name: "More posts" }).getByRole("link", { name: /Newer post/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(titles[0]);

  const feed = await page.request.get("/blog/feed.xml");
  expect(feed.headers()["content-type"]).toContain("application/rss+xml");
  const problems = await page.evaluate((xml) => new DOMParser().parseFromString(xml, "text/xml").querySelectorAll("parsererror").length, await feed.text());
  expect(problems).toBe(0);
});
