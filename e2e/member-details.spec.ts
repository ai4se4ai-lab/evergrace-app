import { expect, test, type Page } from "@playwright/test";

import { alerts, choosePlan, newEmail, signInMember, signUp } from "./support";

const time = (page: Page) => page.getByTestId("current-time");
const saved = (page: Page) =>
  // Preferences are written a moment after the last change.
  page.waitForResponse((response) => response.request().method() === "POST" && response.ok());

test("a refused sign-up keeps what was typed", async ({ page }) => {
  await page.goto("/onboarding");
  await page.getByRole("button", { name: "Start the check-in" }).click();
  for (const answer of ["Seated in a chair", "No", "Rarely or never", "No"]) {
    await page.getByText(answer, { exact: true }).click();
    await page.getByRole("button", { name: /Continue|See my/ }).click();
  }
  await page.getByLabel("Your name (optional)").fill("Rosa");
  await page.getByLabel("Your age (optional)").fill("81");
  await page.getByLabel("Your email address").fill("rosa@home");
  await page.locator("form").getByRole("button").click();
  await expect(page.getByText(/look like an email/)).toBeVisible();
  await expect(page.getByLabel("Your name (optional)")).toHaveValue("Rosa");
  await expect(page.getByLabel("Your age (optional)")).toHaveValue("81");
  await expect(page.getByLabel("Your email address")).toHaveValue("rosa@home");

  await page.goto("/login");
  await page.getByLabel("Your email address").fill("rosa@home");
  await page.locator("main form").getByRole("button").click();
  await expect(page.getByText(/look like an email/)).toBeVisible();
  await expect(page.getByLabel("Your email address")).toHaveValue("rosa@home");
});

test("clearing the filters clears the form too", async ({ page }) => {
  await page.goto("/library");
  await page.getByLabel("Stance").selectOption({ label: "Seated" });
  await page.getByRole("searchbox").fill("breath");
  await page.getByRole("button", { name: "Show videos" }).click();
  await expect(page).toHaveURL(/q=breath/);
  await expect(page.getByLabel("Stance")).toHaveValue("SEATED");
  await page.getByRole("link", { name: "Clear filters" }).click();
  await expect(page).toHaveURL(/\/library$/);
  await expect(page.getByLabel("Stance")).toHaveValue("");
  await expect(page.getByRole("searchbox")).toHaveValue("");

  // A search with no match, and addresses nobody should have, still make sense.
  await page.goto("/library?q=zzzz");
  await expect(page.getByText(/Nothing matches those filters/)).toBeVisible();
  for (const query of ["page=999", "page=-1", "page=abc", "focus=Nope", "access=HACK&sort=x&length=y", "q=%25", "q=a&q=b"]) {
    const response = await page.goto(`/library?${query}`);
    expect(response!.status(), query).toBe(200);
    await expect(page.getByRole("heading", { name: "Video Library" })).toBeVisible();
  }
});

test("the player's controls all do what they say", async ({ page }) => {
  await signUp(page);
  await page.goto("/library/seated-balance-and-breathing");
  const video = page.locator("video");
  const state = () =>
    video.evaluate((v: HTMLVideoElement) => ({ muted: v.muted, rate: v.playbackRate, paused: v.paused, at: Math.round(v.currentTime) }));
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThan(0);

  await page.getByRole("button", { name: "Forward 10s" }).click();
  await page.getByRole("button", { name: "Forward 10s" }).click();
  await expect(time(page)).toHaveText("0:20");
  await page.getByRole("button", { name: "Back 10s" }).click();
  await expect(time(page)).toHaveText("0:10");
  await page.getByLabel("Seek within the video").focus();
  await page.keyboard.press("ArrowRight");
  await expect(time(page)).toHaveText("0:11");
  await page.keyboard.press("End");
  await expect(time(page)).toHaveText("12:00");
  await page.keyboard.press("Home");
  await expect(time(page)).toHaveText("0:00");

  await page.getByRole("button", { name: "Sound on" }).click();
  expect((await state()).muted).toBe(true);
  await page.getByRole("button", { name: "Sound off" }).click();
  expect((await state()).muted).toBe(false);
  await page.getByLabel("Speed").selectOption("1.5");
  expect((await state()).rate).toBe(1.5);

  await page.getByRole("button", { name: /Now let the breath out/ }).click();
  await expect.poll(async () => (await state()).paused).toBe(false);
  const caption = page.locator("video + div", { hasText: "Now let the breath out" });
  await expect(caption).toBeVisible();
  await page.getByRole("button", { name: "Subtitles: On" }).click();
  await expect(caption).toBeHidden();
  expect((await state()).rate).toBe(1.5);

  const reported = page.waitForResponse((r) => r.url().endsWith("/api/progress"));
  await page.getByRole("button", { name: "Pause" }).click();
  await reported;
  await page.reload();
  await page.getByRole("button", { name: "Start from the beginning" }).click();
  await expect(time(page)).toHaveText("0:00");

  await page.getByRole("button", { name: "Full screen" }).click();
  // iPhones do it another way, which only a real one can show; see player.test.tsx.
  if (await page.evaluate(() => document.fullscreenEnabled)) {
    await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true);
  }
});

test("lessons can be unticked, and ticks belong to one member", async ({ page, browser }) => {
  await signUp(page);
  await page.goto("/library/seated-balance-and-breathing");
  const lesson = page.getByRole("button", { name: /Sitting tall/ });
  for (const pressed of ["true", "false", "true"]) {
    await lesson.click();
    await expect(lesson).toHaveAttribute("aria-pressed", pressed);
  }
  const other = await (await browser.newContext()).newPage();
  await signUp(other);
  await other.goto("/library/seated-balance-and-breathing");
  await expect(other.getByText("0 of 9 lessons complete")).toBeVisible();
});

test("masters and levels can be followed and unfollowed", async ({ page }) => {
  await signUp(page);
  await choosePlan(page, "Member");
  for (const name of [/Master Ken Ryu/, /Level 0 — Foundations/]) {
    await page.goto("/dashboard");
    const chip = page.getByRole("button", { name });
    for (const pressed of ["true", "false"]) {
      const done = saved(page);
      await chip.click();
      await done;
      await page.waitForLoadState("networkidle"); // The page refreshes itself after saving.
      await page.reload();
      await expect(chip).toHaveAttribute("aria-pressed", pressed);
    }
  }
});

test("display choices last, and follow a member to another device", async ({ page, browser }) => {
  const email = await signUp(page);
  await page.getByRole("button", { name: "Accessibility" }).click();
  await page.getByRole("switch", { name: "High contrast" }).click();
  const done = saved(page);
  await page.getByRole("button", { name: /^A — / }).last().click();
  await done;
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Accessibility" })).toBeFocused();

  const html = (target: Page) => target.locator("html");
  await page.reload();
  await expect(html(page)).toHaveAttribute("data-contrast", "high");
  await expect(html(page)).toHaveAttribute("data-text-size", "24");

  const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await signInMember(phone, email);
  await expect(html(phone)).toHaveAttribute("data-text-size", "24");
  // The largest text on the smallest screen must not push the page sideways.
  for (const path of ["/dashboard", "/", "/library", "/library/seated-balance-and-breathing", "/account", "/notifications", "/about", "/blog", "/onboarding"]) {
    await phone.goto(path);
    const extra = await phone.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(extra, path).toBeLessThanOrEqual(1);
  }
});

test("signing out closes the account, even with the back button", async ({ page }) => {
  await signUp(page);
  await page.goto("/account");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("link", { name: "Log in" }).first()).toBeVisible();
  await page.goBack();
  await page.waitForLoadState();
  // The page may already be on its way to the sign-in page, which cancels this.
  await page.goto("/account").catch(() => {});
  await expect(page).toHaveURL(/\/login/);
});

test("the carousel turns by hand, and the keyboard reaches everything", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#main$/);

  const slides = page.getByRole("region", { name: "What EverGrace offers" });
  const heading = slides.getByRole("heading");
  await slides.hover();
  const first = await heading.textContent();
  await slides.getByRole("button", { name: "Next slide" }).click();
  await expect(heading).not.toHaveText(first!);
  await slides.getByRole("button", { name: "Previous slide" }).click();
  await expect(heading).toHaveText(first!);
  await slides.getByRole("button", { name: "Previous slide" }).click();
  await expect(heading).not.toHaveText(first!);
  await slides.getByRole("button", { name: `Show ${first}` }).click();
  await expect(heading).toHaveText(first!);
});

test("posts open from the journal, and missing pages say so", async ({ page }) => {
  await page.goto("/blog");
  const title = (await page.getByRole("article").first().getByRole("heading").textContent())!;
  await page.getByRole("article").first().getByRole("heading").getByRole("link").click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await page.getByRole("link", { name: /Back to the journal/ }).click();
  await expect(page).toHaveURL(/\/blog$/);
  for (const path of ["/blog/nope", "/nope", "/library/nope"]) {
    expect((await page.goto(path))!.status(), path).toBe(404);
    await expect(page.getByRole("main").getByRole("link").first()).toBeVisible();
  }
});

test("details that make no sense are refused with a reason", async ({ page }) => {
  await signUp(page);
  await page.goto("/account");
  const age = page.getByLabel("Your age");
  await age.fill("7");
  await page.getByRole("button", { name: "Save my details" }).click();
  expect(await age.evaluate((input: HTMLInputElement) => input.validity.valid)).toBe(false);
  await page.reload(); // Clears the browser's own message, which can cover what is below.
  await page.getByText("Delete my account", { exact: true }).click();
  await page.locator("details").getByRole("textbox").fill(newEmail());
  await expect(page.locator("details").getByRole("button")).toBeDisabled();
  await expect(alerts(page)).toHaveCount(0);
});
