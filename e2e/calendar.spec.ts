import { expect, test, type Page } from "@playwright/test";

import { RUN, signInMember, signInStaff } from "./support";

/** A quiet month far ahead, so the demo classes are not in the way. */
const MARCH = "/admin/calendar?view=month&date=2031-03-01";
const entry = (page: Page, title: string) => page.getByRole("button", { name: new RegExp(title) });
/** Hides what other runs left behind. */
const only = (page: Page, title: string) => page.getByLabel("Find on the calendar").fill(title);
const view = (page: Page, name: string) => page.getByRole("group", { name: "View" }).getByRole("button", { name });

async function add(page: Page, title: string, day: RegExp) {
  await page.getByRole("button", { name: day }).click();
  await page.getByRole("dialog").getByLabel("Title").fill(title);
}
const save = async (page: Page) => {
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
};

test.beforeEach(async ({ page }) => signInStaff(page));

test("a weekly class is added, seen in every view, called off for a day, and deleted", async ({ page }) => {
  const title = `Class ${RUN}`;
  await page.goto(MARCH);
  await add(page, title, /Schedule something on Monday, March 3$/);
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Starts").fill("14:00");
  await dialog.getByLabel("Ends").fill("13:00");
  await dialog.getByLabel("Repeats").selectOption({ label: "Every week" });
  await dialog.getByRole("button", { name: "Wednesday" }).click();
  await dialog.getByLabel(/^Until/).fill("2031-03-31");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByRole("alert")).toContainText("after the start");
  await dialog.getByLabel("Ends").fill("15:00");
  await save(page);
  await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
  await only(page, title);
  await expect(entry(page, title)).toHaveCount(9);

  await view(page, "Week").click();
  await expect(page).toHaveURL(/view=week/);
  await view(page, "Year").click();
  await expect(page.getByRole("button", { name: "March 2031, 9 scheduled" })).toBeVisible();
  await page.getByRole("button", { name: "March 2031, 9 scheduled" }).click();

  await entry(page, title).nth(1).click();
  await dialog.getByRole("button", { name: "Call off this day" }).click();
  await page.getByRole("button", { name: "Call it off" }).click();
  await expect(entry(page, title)).toHaveCount(8);

  // A repeating class stays put when dragged, and letting go of it opens nothing.
  await page.goto("/admin/calendar?view=week&date=2031-03-12");
  await entry(page, title).first().scrollIntoViewIfNeeded();
  const { x, y, width, height } = (await entry(page, title).first().boundingBox())!;
  await page.mouse.move(x + width / 2, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(x + width / 2, y + height * 1.7, { steps: 5 });
  await page.mouse.up();
  await expect(dialog).toHaveCount(0);
  await page.goto(MARCH);

  // The address brings back the same screen.
  await view(page, "List").click();
  await page.reload();
  await expect(view(page, "List")).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: new RegExp(title) }).first().click();
  await dialog.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("dialog", { name: /^Delete/ }).getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText(`Deleted “${title}”.`)).toBeVisible();
  await expect(page.getByRole("button", { name: new RegExp(title) })).toHaveCount(0);
});

test("an event is dragged to another day, and to another time", async ({ page }) => {
  // Both ends of the drag have to be on the screen.
  await page.setViewportSize({ width: 1280, height: 1100 });
  // Nor may the page still be gliding to the search box when the entry is picked up.
  await page.emulateMedia({ reducedMotion: "reduce" });
  const title = `Move ${RUN}`;
  await page.goto(MARCH);
  await add(page, title, /Schedule something on Tuesday, March 11/);
  await page.getByRole("dialog").getByLabel("Type").selectOption("EVENT");
  await save(page);
  await only(page, title);
  await expect(entry(page, title)).toHaveCount(1);
  const target = page.getByRole("listitem").filter({ has: page.getByRole("button", { name: /Schedule something on Thursday, March 13/ }) });
  await entry(page, title).dragTo(target);
  await expect(page.getByRole("button", { name: new RegExp(`${title}.*Thursday, March 13, 10 am to 11 am`) })).toBeVisible();

  await page.goto("/admin/calendar?view=week&date=2031-03-13");
  await only(page, title);
  const block = entry(page, title);
  await block.scrollIntoViewIfNeeded();
  const { x, y, width, height } = (await block.boundingBox())!;
  // One hour is as tall as this one-hour event. Held near its foot, it still lands two hours lower.
  await page.mouse.move(x + width / 2, y + height - 8);
  await page.mouse.down();
  await page.mouse.move(x + width / 2, y + height + 20, { steps: 4 });
  await page.mouse.move(x + width / 2, y + height * 3 - 8, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByRole("button", { name: new RegExp(`${title}.*Thursday, March 13, 12 pm to 1 pm`) })).toBeVisible();
});

test("a link that opens the form does not open it again after saving", async ({ page }) => {
  await page.goto("/admin/calendar?new=1");
  await page.getByRole("dialog").getByLabel("Title").fill(`Link ${RUN}`);
  await page.getByRole("dialog").getByLabel("Day", { exact: true }).fill("2031-05-06");
  await save(page);
  await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
  await page.goto("/admin/calendar?view=month&date=2031-05-01");
  await expect(entry(page, `Link ${RUN}`)).toHaveCount(1);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test.describe("staff far behind the server’s clock", () => {
  // Eleven hours behind and fourteen ahead: at any moment their day differs from one of these.
  for (const timezoneId of ["Pacific/Pago_Pago", "Pacific/Kiritimati"]) {
    test.describe(timezoneId, () => {
      test.use({ timezoneId });
      test("see their own day as today", async ({ page }) => {
        await page.goto("/admin/calendar?view=month");
        const local = new Intl.DateTimeFormat("en-US", { timeZone: timezoneId, weekday: "long", month: "long", day: "numeric" }).format(new Date());
        await expect(page.locator('[aria-current="date"]')).toHaveAccessibleName(`Schedule something on ${local}`);
      });
    });
  }
});

test("filters, search, shortcuts and full screen", async ({ page }) => {
  const title = `Find ${RUN}`;
  await page.goto(MARCH);
  await add(page, title, /Schedule something on Friday, March 21/);
  await save(page);
  await page.getByRole("button", { name: /^Classes/ }).click();
  await expect(entry(page, title)).toHaveCount(0);
  await page.getByRole("button", { name: /^Classes/ }).click();
  await page.getByLabel("Find on the calendar").fill("no such thing");
  await expect(page.getByText(/Nothing here matches/)).toBeVisible();
  await page.getByLabel("Find on the calendar").fill("");

  await page.getByRole("heading", { level: 2, name: "March 2031" }).click();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("heading", { name: "April 2031" })).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("f");
  await expect(page.getByRole("button", { name: "Exit full screen" })).toBeVisible();
  expect(await page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true);
  // Editing still works there, and saving does not leave it.
  await entry(page, title).click();
  await page.getByRole("dialog").getByLabel("Where (optional)").fill("Garden room");
  await save(page);
  await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
  await page.getByRole("button", { name: "Exit full screen" }).click();
  await expect(page.getByRole("button", { name: "Full screen", exact: true })).toBeVisible();
  expect(await page.evaluate(() => Boolean(document.fullscreenElement))).toBe(false);

  // Quick search opens the event itself.
  await page.goto("/admin");
  await page.keyboard.press("Control+k");
  await page.getByRole("combobox").fill(title);
  await page.getByRole("option", { name: new RegExp(title) }).click();
  await expect(page.getByRole("dialog").getByLabel("Title")).toHaveValue(title);
});

test("members cannot open it", async ({ browser }) => {
  const member = await (await browser.newContext()).newPage();
  await signInMember(member, "margaret-ellison@example.com");
  await member.goto("/admin/calendar");
  await expect(member).toHaveURL(/\/dashboard/);
});
