import { expect, test } from "@playwright/test";

import { signInMember, signInStaff } from "./support";

const MARGARET = "margaret-ellison@example.com";

test("staff find a member from anywhere, by keyboard alone", async ({ page }) => {
  await signInStaff(page);
  await page.goto("/admin/settings");
  await page.keyboard.press("Control+k");
  const box = page.getByRole("combobox", { name: "Search EverGrace" });
  await expect(box).toBeFocused();
  await box.fill("margaret");
  const members = page.getByRole("group", { name: "Members" });
  await expect(members.getByRole("option", { name: /Margaret Ellison/ })).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/admin\/users\/.+/);
  await expect(page.getByRole("heading", { name: "Margaret Ellison" })).toBeVisible();
  await expect(box).toBeHidden();
});

test("a member’s search opens videos, and never finds people", async ({ page }) => {
  await signInMember(page, MARGARET);
  // Asking for the console's results changes nothing for a member.
  const answer = await (await page.request.get("/api/search?area=admin&q=ellison")).json();
  expect(answer).toEqual({ groups: [] });

  await page.getByRole("button", { name: "Search" }).click();
  await page.getByRole("combobox").fill("silken");
  await page.getByRole("option", { name: /Eight Silken Breaths/ }).click();
  await expect(page).toHaveURL(/\/library\/the-eight-silken-breaths/);
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Video Library" })).toHaveAttribute("aria-current", "page");
});

test("signed-out visitors cannot search", async ({ request }) => {
  expect((await request.get("/api/search?q=balance")).status()).toBe(401);
});

test("the overview leads to the lists it counts", async ({ page }) => {
  await signInStaff(page);
  const atRisk = page.getByRole("link", { name: /^At risk \d+$/ });
  const count = Number((await atRisk.textContent())!.match(/\d+$/)![0]);
  await atRisk.click();
  await expect(page).toHaveURL(/status=AT_RISK/);
  await expect(page.getByText(`Showing ${count} member`)).toBeVisible();
  await expect(page.getByLabel("Status")).toHaveValue("AT_RISK");

  await page.goto("/admin/videos?status=DRAFT");
  await expect(page.getByRole("heading", { name: /^Draft videos/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "Evening Wind-Down" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Three Calm Breaths" })).toHaveCount(0);
});

test("the sidebar folds, and stays folded", async ({ page }) => {
  await signInStaff(page);
  const toggle = page.getByRole("button", { name: "Sidebar" });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await page.reload();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await page.getByRole("navigation", { name: "Admin sections" }).getByRole("link", { name: "Members" }).click();
  await expect(page).toHaveURL(/\/admin\/users$/);
});

test("on a phone the menu opens, leads somewhere, and closes", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signInMember(page, MARGARET);
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.getByRole("dialog").getByRole("link", { name: "Account" }).click();
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByRole("dialog")).toBeHidden();
  await page.getByRole("button", { name: "Your menu" }).click();
  await page.getByRole("dialog", { name: "Your menu" }).getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/$/);
});
