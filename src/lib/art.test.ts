import { existsSync, readFileSync, readdirSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { aboutPillars, features } from "@/content/site";

import { categoryArt, postArt, videoArt } from "./art";

const file = (url: string) => `public${url}`;

describe("pictures", () => {
  it("has a file for every drawing the site can ask for", () => {
    const videos = readdirSync("public/art").filter((name) => name.startsWith("video-"));
    expect(videos).toHaveLength(14);
    for (const name of videos) expect(videoArt(name.slice(6, -4), "Balance")).toBe(`/art/${name}`);

    // The names must be those that the demo videos and posts really get.
    const seed = readFileSync("prisma/seed.ts", "utf8");
    const slugs = [...seed.matchAll(/^    title: "(.+)",$/gm)].map(([, title]) =>
      title.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""),
    );
    const own = slugs.filter(
      (slug) => videoArt(slug, "").startsWith("/art/video-") || postArt(slug, "").startsWith("/art/post-"),
    );
    expect(own).toHaveLength(14 + 6);

    const urls = [
      ...["Balance", "Breathing", "Joint health", "Safety", "Community", "Wellbeing", "Brand new"].flatMap(
        (name) => [categoryArt(name), postArt("something-new", name), videoArt("something-new", name)],
      ),
      ...[...features, ...aboutPillars].map((item) => item.image),
    ];
    for (const url of urls) expect(existsSync(file(url)), url).toBe(true);
  });

  it("falls back from the item to its topic, then to a general picture", () => {
    expect(postArt("meet-margaret-90-days-on-the-mat-at-74", "Community")).toBe("/art/post-ninety-days.svg");
    expect(videoArt("new", " joint HEALTH ")).toBe("/art/focus-joint-health.svg");
    expect(videoArt("new", "constructor")).toMatch(/^\/art\/[a-z-]+\.svg$/);
    expect(postArt("constructor", "Recipes")).toBe("/art/journal.svg");
  });
});
