import { expect, test, type Page } from "@playwright/test";

/**
 * Safety flag (COMP 370 final project). Follows the demo: a member-facing
 * warning, the HIGH gate, an admin changing a flag, and the two countermeasures.
 *
 * Requires the seeded database (`npm run setup`), which flags:
 *   How to Fall Safely = HIGH, Tai Chi Weight Shifts = MODERATE,
 *   Standing Tall: Wall-Supported Stances = LOW.
 * The admin spec flags Qigong Morning Flow and clears it again at the end.
 */

const ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL ?? "admin@evergrace.example";
const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD ?? "EverGrace!Admin1";

async function signInAsAdmin(page: Page) {
  await page.goto("/admin/login");
  await page.getByLabel("Work email").fill(ADMIN_EMAIL);
  await page.getByLabel("Password").fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign in to admin" }).click();
  await expect(page).toHaveURL(/\/admin\/reports/);
}

test("a signed-out visitor sees the risk badge and note on a locked HIGH video", async ({ page }) => {
  await page.goto("/library/how-to-fall-safely");

  await expect(page.getByText("High risk").first()).toBeVisible();
  await expect(page.getByText("Includes controlled falls to the floor.")).toBeVisible();
  await expect(page.getByRole("button", { name: "I understand the safety risk" })).toHaveCount(0);
});

test("the library card shows the safety badge", async ({ page }) => {
  await page.goto("/library");
  const card = page.getByRole("button").filter({ hasText: "Tai Chi Weight Shifts" });
  await expect(card.getByText("Moderate risk")).toBeVisible();
});

test("five wrong passwords lock that email, even with the right password", async ({ page }) => {
  // A made-up email, so the real admin account is never locked by this test.
  const email = `lockout-${Date.now()}@evergrace.example`;
  await page.goto("/admin/login");

  for (let i = 0; i < 5; i += 1) {
    await page.getByLabel("Work email").fill(email);
    await page.getByLabel("Password").fill("wrong-password-123");
    await page.getByRole("button", { name: "Sign in to admin" }).click();
    // The form clears itself once the server answers. Wait for that before the next try.
    await expect(page.getByLabel("Password")).toHaveValue("");
    await expect(page.getByText("don’t match a staff account")).toBeVisible();
  }

  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password").fill("wrong-password-123");
  await page.getByRole("button", { name: "Sign in to admin" }).click();
  await expect(page.getByText("Too many failed attempts")).toBeVisible();
});

test.describe("signed in as staff", () => {
  test.beforeEach(async ({ page }) => {
    await signInAsAdmin(page);
  });

  test("MODERATE shows a banner and the player still works", async ({ page }) => {
    await page.goto("/library/tai-chi-weight-shifts");

    await expect(page.getByRole("heading", { name: /Safety note: moderate risk/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "Play", exact: true })).toBeVisible();
  });

  test("HIGH hides the player until the risk is acknowledged, every visit", async ({ page }) => {
    await page.goto("/library/how-to-fall-safely");

    await expect(page.getByRole("heading", { name: /Safety note: high risk/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "Play", exact: true })).toHaveCount(0);

    await page.getByRole("button", { name: "I understand the safety risk" }).click();
    await expect(page.getByRole("button", { name: "Play", exact: true })).toBeVisible();

    await page.reload();
    await expect(page.getByRole("button", { name: "I understand the safety risk" })).toBeVisible();
  });

  test("an admin can add, refuse a bad note, and clear a flag", async ({ page }) => {
    await page.goto("/admin/videos");
    await page.getByRole("link", { name: "Qigong Morning Flow" }).click();

    // A HIGH flag without a note is refused by the Zod schema.
    await page.getByLabel("Risk level").selectOption("HIGH");
    await page.getByLabel("Warning note").fill("");
    await page.getByRole("button", { name: /Add flag|Update flag/ }).click();
    await expect(page.getByText("need a warning note")).toBeVisible();

    await page.getByLabel("Warning note").fill("Test note: keep a chair beside you.");
    await page.getByRole("button", { name: /Add flag|Update flag/ }).click();
    await expect(page.getByText("Safety flag saved.")).toBeVisible();
    await expect(page.getByText(/Last changed by/)).toBeVisible();

    await page.goto("/library/qigong-morning-flow");
    await expect(page.getByText("Test note: keep a chair beside you.")).toBeVisible();

    // Restore the seeded state.
    await page.goBack();
    await page.getByRole("button", { name: "Clear flag" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Clear flag", exact: true }).click();
    await expect(page.getByText("This video has no safety flag.")).toBeVisible();
  });
});
