import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

import { alerts, checkIn, choosePlan, emailTo, newEmail, signInMember, signUp } from "./support";

const card = (page: Page, title: string) => page.getByRole("article").filter({ hasText: title }).first();
const readyToPlay = (page: Page) => expect(page.getByRole("button", { name: "Play", exact: true })).toBeVisible();

test("a new member signs up, practises, and sees it on the dashboard", async ({ page }) => {
  await signUp(page);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Eva");
  // Shown beside the greeting where there is room for it.
  await expect(page.getByText("Your track: Seated")).toBeVisible({ visible: page.viewportSize()!.width >= 1024 });

  await page.goto("/library/seated-balance-and-breathing");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  const time = page.getByTestId("current-time");
  await expect(time).toHaveText("0:03", { timeout: 15_000 });

  // Seeking works, and pausing reports what was played.
  await page.getByRole("button", { name: /Now let the breath out/ }).click();
  await expect(time).toHaveText("0:42", { timeout: 15_000 });
  const reported = page.waitForResponse((r) => r.url().endsWith("/api/progress"));
  await page.getByRole("button", { name: "Pause" }).click();
  const response = await reported;
  expect(response.status()).toBe(200);
  const { played } = response.request().postDataJSON();
  expect(played).toBeGreaterThan(3);
  expect(played).toBeLessThan(15); // Not the 40 seconds that were skipped.

  await page.reload();
  await expect(page.getByText(/kept your place at 0:4/)).toBeVisible();

  const lesson = page.getByRole("button", { name: /Sitting tall/ });
  await lesson.click();
  await expect(lesson).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("1 of 9 lessons complete")).toBeVisible();

  await page.goto("/dashboard");
  const stat = (name: string) => page.getByText(name, { exact: true }).locator("..");
  await expect(stat("Current streak")).toContainText("1");
  await expect(stat("Lessons complete")).toContainText("1");
});

test("the mood check-in and saved lists survive a reload", async ({ page }) => {
  await signUp(page);
  const mood = page.getByRole("slider", { name: /body feeling/ });
  await mood.focus();
  await mood.press("ArrowRight");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.reload();
  await expect(mood).toHaveValue("4");

  await page.goto("/library");
  const like = card(page, "Three Calm Breaths").getByRole("button", { name: "Like" });
  await like.click();
  await expect(like).toHaveAttribute("aria-pressed", "true");
  await page.waitForLoadState("networkidle");
  await page.goto("/dashboard");
  await page.getByRole("tab", { name: /Liked \(1\)/ }).click();
  await expect(page.getByRole("tabpanel").getByText("Three Calm Breaths")).toBeVisible();
});

test("each plan opens exactly its videos, all the way up and back down", async ({ page }) => {
  test.slow();
  await signUp(page, { mobility: "Freely standing on my own" });
  const locked = async () => {
    await page.goto("/library?focus=Safety&sort=title");
    const names = ["Getting Up From the Floor", "Steady on the Stairs", "How to Fall Safely"];
    return Promise.all(names.map((name) => card(page, name).getByText("Upgrade to watch").isVisible()));
  };
  expect(await locked()).toEqual([false, true, true]);

  // Upgrading from a locked video returns to it, open.
  await card(page, "Steady on the Stairs").getByRole("button", { name: "Steady on the Stairs" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Upgrade to Member" }).click();
  await page.getByRole("button", { name: "Confirm upgrade" }).click();
  await expect(page).toHaveURL(/steady-on-the-stairs/);
  await readyToPlay(page);
  expect(await locked()).toEqual([false, false, true]);

  // Early access is for Premium alone, though the video is for Members.
  await page.goto("/library/walking-like-water");
  await expect(page.getByRole("button", { name: "See plans" })).toBeVisible();

  await choosePlan(page, "Premium");
  expect(await locked()).toEqual([false, false, false]);
  await page.goto("/library/walking-like-water");
  await readyToPlay(page);

  // Cancelling keeps what was paid for, and can be undone.
  await choosePlan(page, "Basic");
  await expect(page.getByRole("button", { name: "Stay on the Premium plan" })).toBeVisible();
  expect(await locked()).toEqual([false, false, false]);
  await page.goto("/account");
  await page.getByRole("button", { name: "Stay on the Premium plan" }).click();
  await expect(page.getByText(/Renews on/)).toBeVisible();
  await expect(page.getByRole("cell", { name: "$19.00" })).toBeVisible();
});

test("following is offered with a paid plan, and is remembered", async ({ page }) => {
  await signUp(page);
  const chip = page.getByRole("button", { name: "Breathing", exact: false }).filter({ hasNotText: "Master" }).first();
  await expect(chip).toBeDisabled();

  await choosePlan(page, "Member");
  await page.goto("/dashboard");
  await chip.click();
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  await page.waitForLoadState("networkidle");
  await page.reload();
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  await expect(card(page, "Three Calm Breaths")).toBeVisible();
});

test("moderate sessions wait for a doctor’s advice on the Seated track", async ({ page }) => {
  await signUp(page);
  await choosePlan(page, "Premium");
  await page.goto("/library/how-to-fall-safely");
  const unlock = page.getByRole("button", { name: "Unlock moderate sessions" });
  await expect(unlock).toBeDisabled();
  await page.getByRole("checkbox").check();
  await unlock.click();
  await readyToPlay(page);

  await checkIn(page);
  await expect(page.getByRole("heading", { name: "Your track is saved" })).toBeVisible();
  await page.goto("/library/how-to-fall-safely");
  await expect(unlock).toBeVisible();
});

test("a member manages their details, downloads their data, and leaves", async ({ page }) => {
  const email = await signUp(page);
  await page.goto("/account");
  await page.getByLabel("Your name").fill("Grace Renamed");
  await page.getByRole("button", { name: "Save my details" }).click();
  await expect(page.getByRole("status")).toContainText("saved");

  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download my information" }).click();
  const data = JSON.parse(await readFile(await (await download).path(), "utf8"));
  expect(data).toMatchObject({ email, name: "Grace Renamed", healthAnswers: { mobility: "seated" } });

  await page.getByText("Delete my account", { exact: true }).click();
  const box = page.getByLabel(`Type ${email} to confirm`);
  await box.fill(email);
  await page.locator("details").getByRole("button").click();
  await expect(page).toHaveURL(/\/\?deleted=1/);
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login/);
});

test("sign-in links work once, return to the page asked for, and are limited", async ({ page }) => {
  const email = newEmail();
  await page.goto("/account");
  await expect(page).toHaveURL(/\/login\?next=%2Faccount/);
  await page.getByLabel("Your email address").fill(email);
  const send = page.locator("main form").getByRole("button");
  await send.click();
  await expect(page.getByRole("status")).toContainText(email);
  const link = (await emailTo(email, /sign-in link/)).Text.match(/https?:\/\/\S+/)![0];
  await page.goto(link);
  await expect(page).toHaveURL(/\/account$/);

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto(link);
  await expect(alerts(page)).toContainText(/expired|used/);

  for (let i = 0; i < 6; i += 1) {
    await page.goto("/login");
    await page.getByLabel("Your email address").fill(email);
    await send.click();
    await expect(page.getByRole("status").or(alerts(page))).toBeVisible();
  }
  await expect(alerts(page)).toContainText("Too many attempts");
});

test("the seeded member signs in and finds their history", async ({ page }) => {
  await signInMember(page, "margaret-ellison@example.com");
  await expect(page).toHaveURL(/\/dashboard/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Margaret");
  await expect(page.getByText("Practice by focus")).toBeVisible();
});
