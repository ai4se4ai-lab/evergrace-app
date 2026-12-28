import { expect, test } from "@playwright/test";

/**
 * Smoke coverage for the journeys a visitor can complete without an account,
 * plus the access-gating rule that matters most (spec §6.7).
 */

test("landing page presents the hero and both calls to action", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Move with confidence, at your own pace.",
  );
  await expect(page.getByRole("link", { name: /Begin — it’s free/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "Browse videos" })).toBeVisible();
});

test("library shows each video's details before playback, locked or not", async ({ page }) => {
  await page.goto("/library");

  const firstCard = page.getByRole("article").first();
  await expect(firstCard).toContainText("Intensity");
  await expect(firstCard).toContainText("Stance");
  await expect(firstCard).toContainText("Focus");
  await expect(firstCard).toContainText("Length");
});

test("focus filters are query-string driven and shareable", async ({ page }) => {
  await page.goto("/library?focus=Balance");
  await expect(page.getByRole("link", { name: "Balance", exact: true })).toHaveAttribute(
    "aria-current",
    "true",
  );
});

test("the library is searched, filtered, sorted and paged by its address", async ({ page }) => {
  await page.goto("/library");
  await page.getByRole("searchbox").fill("breath");
  await page.getByLabel("Access").selectOption("FREE");
  await page.getByLabel("Sort by").selectOption("shortest");
  await page.getByRole("button", { name: "Show videos" }).click();
  await expect(page).toHaveURL(/q=breath/);
  await expect(page.getByRole("article").first()).toContainText("Three Calm Breaths");
  for (const card of await page.getByRole("article").all()) await expect(card).toContainText("Free");

  await page.goto("/library?q=nothing-like-this");
  await expect(page.getByRole("article")).toHaveCount(0);

  await page.goto("/library");
  await page.getByRole("link", { name: /Next/ }).click();
  await expect(page).toHaveURL(/page=2/);
  await expect(page.getByRole("article").first()).toBeVisible();
});

test("a premium video is locked for a signed-out visitor", async ({ page }) => {
  await page.goto("/library/tai-chi-weight-shifts");

  await expect(page.getByText(/is a Premium video/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Log in" }).first()).toBeVisible();
});

test("a free video plays for a signed-out visitor", async ({ page }) => {
  await page.goto("/library/seated-balance-and-breathing");

  // `exact` matters: the syllabus chapter triggers are also buttons.
  await expect(page.getByRole("button", { name: "Play", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Transcript" })).toBeVisible();
});

test("the health check-in scores answers and recommends a track", async ({ page }) => {
  await page.goto("/onboarding");
  await page.getByRole("button", { name: "Start the check-in" }).click();
  await expect(page.locator("legend")).toBeInViewport({ ratio: 1 });

  await page.getByText("Seated in a chair").click();
  await page.getByRole("button", { name: "Continue" }).click();

  await page.getByText("No", { exact: true }).click();
  await page.getByRole("button", { name: "Continue" }).click();

  await page.getByText("Rarely or never").click();
  await page.getByRole("button", { name: "Continue" }).click();

  await page.getByText("No", { exact: true }).click();
  await page.getByRole("button", { name: "Continue" }).click();

  // Seated mobility preference forces the Seated track.
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Seated");
  await expect(page.getByText(/high-intensity videos are locked/)).toBeVisible();
});

test("admin routes redirect anonymous visitors to the staff sign-in", async ({ page }) => {
  await page.goto("/admin/reports");
  await expect(page).toHaveURL(/\/admin\/login/);
});

test("every admin section is guarded, not just the entry point", async ({ page }) => {
  for (const path of [
    "/admin/settings",
    "/admin/feedback",
    "/admin/content/blog",
    "/admin/content/categories",
    "/admin/videos/levels",
  ]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/admin\/login/);
  }
});

test("an unknown video URL returns a real 404, not a 200 shell", async ({ page }) => {
  // Regression guard: a Suspense boundary above the page (e.g. a root
  // loading.tsx) commits a 200 before notFound() runs, which would let
  // crawlers index missing pages.
  const response = await page.goto("/library/no-such-video");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("couldn’t find that page");
});

test("the accessibility panel changes the root text size", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Accessibility" }).click();

  await page.getByRole("button", { name: /Large/ }).click();
  await expect(page.locator("html")).toHaveAttribute("data-text-size", "24");
});

test("the theme opens from its button, and changes at once for those who prefer less motion", async ({ page }) => {
  await page.goto("/login");
  const html = page.locator("html");
  const reveals = () =>
    page.evaluate(() => document.getAnimations().filter((a) => (a.effect as KeyframeEffect).pseudoElement === "::view-transition-new(root)").length);
  const dark = page.getByRole("radio", { name: "Dark" });

  await dark.click();
  await expect.poll(reveals, { intervals: [20] }).toBe(1);
  await expect(html).toHaveAttribute("data-theme", "dark");
  await expect(html).not.toHaveAttribute("data-vt");
  await expect(dark).toHaveAttribute("aria-checked", "true");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("radio", { name: "Light" }).click();
  await expect(html).toHaveAttribute("data-theme", "light");
  expect(await reveals()).toBe(0);
});

test("every picture on the public pages loads, and nothing is left without one", async ({ page }) => {
  for (const path of ["/", "/about", "/blog", "/library", "/login", "/blog/meet-margaret-90-days-on-the-mat-at-74"]) {
    await page.goto(path);
    const pictures = page.locator("img");
    expect(await pictures.count(), path).toBeGreaterThan(1);
    for (const picture of await pictures.all()) {
      await picture.scrollIntoViewIfNeeded();
      const src = await picture.getAttribute("src");
      await expect
        .poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth), { message: `${path} ${src}` })
        .toBeGreaterThan(0);
    }
    await expect(page.locator(".placeholder-art:not(:has(img))"), path).toHaveCount(0);
  }
  // Demo items have a drawing of their own, not the one for their topic.
  await page.goto("/blog");
  await expect(page.locator('article img[src^="/art/post-"]')).toHaveCount(6);
});
