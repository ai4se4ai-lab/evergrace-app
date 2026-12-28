import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { signInMember, signInStaff } from "./support";

/** Automated WCAG 2.1 AA checks. They find some problems, not all of them. */
async function audit(page: Page, paths: string[], theme?: "dark") {
  const found: string[] = [];
  for (const path of paths) {
    await page.goto(path);
    await page.waitForLoadState("networkidle").catch(() => undefined);
    if (theme) {
      await page.evaluate((value) => (document.documentElement.dataset.theme = value), theme);
      await page.waitForTimeout(250); // Colors fade.
    }
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    for (const { id, nodes } of violations) {
      found.push(`${path}: ${id} at ${nodes.map((node) => node.target.join(" ")).slice(0, 3).join(" | ")}`);
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (overflow > 1) found.push(`${path}: page is ${overflow}px wider than the window`);
  }
  expect(found).toEqual([]);
}
/** Nothing may stick out sideways, even with large text on a small screen. */
async function fits(page: Page, paths: string[]) {
  const found: string[] = [];
  for (const path of paths) {
    await page.goto(path);
    for (const [width, size] of [[320, "16"], [390, "24"], [768, "24"]] as const) {
      await page.setViewportSize({ width, height: 844 });
      await page.evaluate((value) => (document.documentElement.dataset.textSize = value), size);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (overflow > 1) found.push(`${path}: ${overflow}px too wide at ${width}px with ${size}px text`);
    }
  }
  expect(found).toEqual([]);
}
const MEMBER = ["/dashboard", "/account", "/account/email?token=x", "/keep-email?token=x", "/notifications", "/account/confirm?plan=MEMBER"];
const STAFF = ["reports", "videos", "videos/upload", "videos/levels", "users", "content/blog", "content/blog/new", "content/team", "content/categories", "content/masters", "announcements", "staff", "activity", "settings", "feedback", "account"].map((name) => `/admin/${name}`).concat("/admin", ...["week", "month", "year", "list"].map((view) => `/admin/calendar?view=${view}`), "/admin/calendar?new=1");
const PUBLIC = ["/", "/library", "/library/seated-balance-and-breathing", "/library/tai-chi-weight-shifts", "/about", "/blog", "/blog/meet-margaret-90-days-on-the-mat-at-74", "/login", "/onboarding", "/admin/login"];

test.beforeEach(async ({ page }) => page.emulateMedia({ reducedMotion: "reduce" }));

/** The page of one class, with a search under way in its Add people box. */
test("the people in a class", async ({ page }) => {
  await signInStaff(page);
  await page.goto("/admin/calendar?view=list");
  await page.getByRole("button", { name: /Morning qigong/ }).first().click();
  await page.getByRole("link", { name: "Add people to it" }).click();
  await page.getByLabel("Find a member").fill("margaret");
  await page.getByRole("button", { name: /^Add Margaret/ }).first().click();
  await expect(page.getByRole("heading", { name: "People in it (1)" })).toBeVisible();
  const path = new URL(page.url()).pathname;
  const write = (await page.getByRole("link", { name: "Write to this class" }).getAttribute("href"))!;
  await audit(page, [path, write]);
  await audit(page, [path, write], "dark");
  await fits(page, [path, write]);
});

test("public pages", ({ page }) => audit(page, PUBLIC));

test("public pages in the dark theme, on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: /Dark/ }).or(page.getByRole("radio", { name: /Dark/ })).first().click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await audit(page, PUBLIC);
});

test("member pages, on a computer and a phone", async ({ page }) => {
  await signInMember(page, "margaret-ellison@example.com");
  await audit(page, MEMBER);
  await page.setViewportSize({ width: 390, height: 844 });
  await audit(page, MEMBER);
});

test("member pages in the dark theme", async ({ page }) => {
  await signInMember(page, "margaret-ellison@example.com");
  await audit(page, [...MEMBER, "/library", "/library/seated-balance-and-breathing", "/onboarding"], "dark");
});

test("staff pages in the dark theme", async ({ page }) => {
  await signInStaff(page);
  await audit(page, STAFF, "dark");
});

test("staff pages", async ({ page }) => {
  await signInStaff(page);
  await audit(page, STAFF);
});

test("large text and small screens", async ({ page, browser }) => {
  await fits(page, PUBLIC);
  const member = await (await browser.newContext()).newPage();
  await signInMember(member, "margaret-ellison@example.com");
  await fits(member, MEMBER);
  const staff = await (await browser.newContext()).newPage();
  await signInStaff(staff);
  await fits(staff, STAFF);
  for (const list of ["/admin/videos", "/admin/users"]) {
    await staff.goto(list);
    const first = staff.getByRole("table").getByRole("link").first();
    await fits(staff, [(await first.getAttribute("href"))!]);
  }
});
