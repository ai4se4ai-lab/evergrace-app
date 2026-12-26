import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { signInMember, signInStaff } from "./support";

/** Automated WCAG 2.1 AA checks. They find some problems, not all of them. */
async function audit(page: Page, paths: string[]) {
  const found: string[] = [];
  for (const path of paths) {
    await page.goto(path);
    await page.waitForLoadState("networkidle").catch(() => undefined);
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    for (const { id, nodes } of violations) {
      found.push(`${path}: ${id} at ${nodes.map((node) => node.target.join(" ")).slice(0, 3).join(" | ")}`);
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (overflow > 1) found.push(`${path}: page is ${overflow}px wider than the window`);
  }
  expect(found).toEqual([]);
}
const PUBLIC = ["/", "/library", "/library/seated-balance-and-breathing", "/library/tai-chi-weight-shifts", "/about", "/blog", "/login", "/onboarding", "/admin/login"];

test.beforeEach(async ({ page }) => page.emulateMedia({ reducedMotion: "reduce" }));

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
  const pages = ["/dashboard", "/account", "/notifications", "/account/confirm?plan=MEMBER"];
  await audit(page, pages);
  await page.setViewportSize({ width: 390, height: 844 });
  await audit(page, pages);
});

test("staff pages", async ({ page }) => {
  await signInStaff(page);
  await audit(page, ["reports", "videos", "videos/upload", "videos/levels", "users", "content/blog", "content/team", "content/categories", "announcements", "staff", "activity", "settings"].map((name) => `/admin/${name}`));
});
