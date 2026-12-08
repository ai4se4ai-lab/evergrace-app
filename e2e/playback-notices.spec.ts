import { PrismaClient } from "@prisma/client";
import { expect, test, type Page } from "@playwright/test";

/**
 * Pre-playback safety notice (Nursing checklist item 28), driven through the
 * browser the way a demo reviewer would try it:
 *
 *   - a signed-out visitor on a Free + Moderate video sees the notice and a
 *     sign-in form that returns them to the same video, and no player;
 *   - a signed-in viewer on a Moderate + Premium video sees both notices,
 *     confirms them once, and the video plays, also after a reload.
 *
 * Requires the seeded database (`npm run setup`). The signed-in journey uses
 * the seeded admin, because admin sign-in has a real credentials form that
 * works in a production build. The acknowledgements it records are deleted
 * before and after the spec, so it can be run again without re-seeding.
 */

const ADMIN_EMAIL = (process.env.SEED_ADMIN_EMAIL ?? "admin@evergrace.example").toLowerCase();
const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD ?? "EverGrace!Admin1";

const FREE_MODERATE = "/library/standing-balance-practice";
const PREMIUM_MODERATE = "/library/tai-chi-weight-shifts";

const prisma = new PrismaClient();

async function clearAdminAcknowledgements() {
  await prisma.playbackAcknowledgement.deleteMany({ where: { member: { email: ADMIN_EMAIL } } });
}

test.beforeAll(clearAdminAcknowledgements);
test.afterAll(async () => {
  await clearAdminAcknowledgements();
  await prisma.$disconnect();
});

async function signInAsAdmin(page: Page) {
  await page.goto("/admin/login");
  await page.getByLabel("Work email").fill(ADMIN_EMAIL);
  await page.getByLabel("Password").fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign in to admin" }).click();
  await expect(page).toHaveURL(/\/admin\/reports/);
}

/** `exact` matters: the syllabus chapter triggers are also buttons. */
function playButton(page: Page) {
  return page.getByRole("button", { name: "Play", exact: true });
}

test("a signed-out visitor sees the safety notice instead of the player", async ({ page }) => {
  await page.goto(FREE_MODERATE);

  const dialog = page.getByRole("dialog", { name: "Before you play" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Moderate intensity");
  await expect(dialog).toContainText("Sign in to confirm this notice");
  await expect(dialog.getByLabel("Your email address")).toBeVisible();

  // Both sign-in routes carry the video, so the visitor comes back to it.
  await expect(dialog.locator('input[name="next"]')).toHaveValue(FREE_MODERATE);
  await expect(dialog.getByRole("link", { name: "Create a free account" })).toHaveAttribute(
    "href",
    `/onboarding?next=${encodeURIComponent(FREE_MODERATE)}`,
  );

  await expect(playButton(page)).toHaveCount(0);
});

test("closing the notice does not start the video", async ({ page }) => {
  await page.goto(FREE_MODERATE);
  const dialog = page.getByRole("dialog", { name: "Before you play" });
  await expect(dialog).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(playButton(page)).toHaveCount(0);

  await page.getByRole("button", { name: "Read the safety notice" }).click();
  await expect(dialog).toBeVisible();
});

test("a signed-in viewer confirms both notices once, then the video plays", async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto(PREMIUM_MODERATE);

  const dialog = page.getByRole("dialog", { name: "Before you play" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Moderate intensity");
  await expect(dialog).toContainText("Premium session");
  await expect(playButton(page)).toHaveCount(0);

  await dialog.getByRole("button", { name: "I understand, start the video" }).click();

  await expect(dialog).toBeHidden();
  await expect(playButton(page)).toBeVisible();

  // The acknowledgement is stored, not remembered by the browser tab.
  await page.reload();
  await expect(playButton(page)).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Before you play" })).toHaveCount(0);
});

test("a gentle free video still plays with no notice", async ({ page }) => {
  await page.goto("/library/seated-balance-and-breathing");
  await expect(playButton(page)).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Before you play" })).toHaveCount(0);
});
