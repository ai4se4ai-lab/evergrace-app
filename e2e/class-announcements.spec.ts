import { expect, test, type Browser, type Page } from "@playwright/test";

import { alerts, RUN, signInMember, signInStaff, signUp } from "./support";

const open = async (browser: Browser) => (await browser.newContext()).newPage();
const heading = (page: Page, count: number) => page.getByRole("heading", { name: `People in it (${count})` });
const choice = (page: Page) => page.getByLabel("Who gets it").locator("option:checked");
const told = (page: Page) => page.getByRole("status").filter({ hasText: "Sent." });

/** Makes a class and opens its page. */
async function newClass(page: Page, title: string, day?: string) {
  await page.goto("/admin/calendar?new=1");
  await page.getByLabel("Title").fill(title);
  if (day) await page.getByLabel("Day", { exact: true }).fill(day);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.goto(`/admin/calendar?view=month${day ? `&date=${day}` : ""}`);
  await page.getByLabel("Find on the calendar").fill(title);
  await page.getByRole("button", { name: new RegExp(title) }).first().click();
  await page.getByRole("link", { name: "Add people to it" }).click();
  await expect(heading(page, 0)).toBeVisible();
}
async function add(page: Page, search: string) {
  await page.getByLabel("Find a member").fill(search);
  await page.getByRole("listitem").filter({ hasText: search }).getByRole("button", { name: /^Add / }).click();
}
async function write(page: Page, title: string) {
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("Message").fill("We meet in the garden room.");
  await page.getByRole("button", { name: "Send announcement" }).click();
}

test("a class that finished long ago is still the one written to", async ({ page }) => {
  await signInStaff(page);
  await newClass(page, `Past ${RUN}`, "2024-03-05");
  await add(page, "betty-chen@example.com");
  await expect(heading(page, 1)).toBeVisible();
  await page.getByRole("link", { name: "Write to this class" }).click();
  await expect(choice(page)).toContainText(`Past ${RUN}`);
  await expect(page.getByText("How it reaches 1 member")).toBeVisible();
});

test("a link to a deleted class never turns into a message to everyone", async ({ page }) => {
  await signInStaff(page);
  await page.goto("/admin/announcements?class=gone");
  await expect(page.getByText("That class is no longer on the calendar.")).toBeVisible();
  await write(page, `Nobody ${RUN}`);
  await page.waitForTimeout(500);
  await expect(told(page)).toHaveCount(0);
  await page.reload();
  await expect(page.getByText(`Nobody ${RUN}`)).toHaveCount(0);
});

test("a class deleted while the message is being written is refused, and the text is kept", async ({ browser }) => {
  const [writer, colleague] = [await open(browser), await open(browser)];
  await Promise.all([signInStaff(writer), signInStaff(colleague)]);
  await newClass(writer, `Doomed ${RUN}`);
  const back = await writer.getByRole("link", { name: /Back to the calendar/ }).getAttribute("href");
  await add(writer, "betty-chen@example.com");
  await writer.getByRole("link", { name: "Write to this class" }).click();
  await expect(writer.getByText("How it reaches 1 member")).toBeVisible();

  await colleague.goto(back!);
  await expect(colleague.getByRole("link", { name: "See who’s in it (1)" })).toBeVisible();
  await colleague.getByRole("button", { name: "Delete", exact: true }).click();
  await colleague.getByRole("dialog").last().getByRole("button", { name: "Delete", exact: true }).click();
  await expect(colleague.getByText(`Deleted “Doomed ${RUN}”.`)).toBeVisible();

  await write(writer, `Too late ${RUN}`);
  await expect(alerts(writer)).toContainText("no longer on the calendar");
  await expect(writer.getByLabel("Title")).toHaveValue(`Too late ${RUN}`);
});

test("a class whose only member is suspended is not reported as sent", async ({ browser }) => {
  const [staff, member] = [await open(browser), await open(browser)];
  const [email] = await Promise.all([signUp(member), signInStaff(staff)]);
  await newClass(staff, `Paused ${RUN}`);
  await add(staff, email);
  await expect(heading(staff, 1)).toBeVisible();
  const list = staff.url();
  await staff.getByRole("link", { name: "Eva Tester" }).click();
  await expect(staff.getByRole("link", { name: `Paused ${RUN}` })).toBeVisible();
  await staff.getByRole("button", { name: "Suspend access" }).click();
  await staff.getByRole("dialog").getByRole("button", { name: "Suspend", exact: true }).click();
  await expect(staff.getByRole("button", { name: "Restore access" })).toBeVisible();

  await staff.goto(list);
  await expect(staff.getByText("Suspended, gets no announcements")).toBeVisible();
  await staff.getByRole("link", { name: "Write to this class" }).click();
  await expect(staff.getByText("Nobody would get this.")).toBeVisible();
  await write(staff, `Unheard ${RUN}`);
  await expect(alerts(staff)).toContainText("Nobody");
  await expect(told(staff)).toHaveCount(0);
});

test("people are added and removed with the keyboard alone", async ({ page }) => {
  await signInStaff(page);
  await newClass(page, `Keys ${RUN}`);
  const box = page.getByLabel("Find a member");
  await box.fill("example.com");
  for (const count of [1, 2]) {
    await page.getByRole("button", { name: /^Add / }).first().focus();
    await page.keyboard.press("Enter");
    await expect(heading(page, count)).toBeVisible();
    await expect(box).toBeFocused();
  }
  await page.getByRole("button", { name: /^Remove / }).first().focus();
  await page.keyboard.press("Enter");
  await expect(heading(page, 1)).toBeFocused();
});

test("searching: no match, one letter, odd characters, and people already in", async ({ page }) => {
  await signInStaff(page);
  await newClass(page, `Search ${RUN}`);
  const box = page.getByLabel("Find a member");
  const matches = page.getByRole("list", { name: "Matching members" });
  await box.fill("zzzz nobody");
  await expect(page.getByText("No other member matches “zzzz nobody”.")).toBeVisible();
  await box.fill("b");
  await expect(page.getByText(/No other member/)).toHaveCount(0);
  await expect(matches).toHaveCount(0);
  for (const odd of ["%%", "__", "\\\\", "' OR 1=1"]) {
    await box.fill(odd);
    await expect(page.getByText(`No other member matches “${odd}”.`)).toBeVisible();
  }
  await box.fill("  BETTY  ");
  await matches.getByRole("button", { name: "Add Betty Chen" }).click();
  await expect(heading(page, 1)).toBeVisible();
  await expect(page.getByText("No other member matches “BETTY”.")).toBeVisible();
  // Staff can't be put in a class.
  await box.fill("admin@evergrace");
  await expect(page.getByText(/No other member matches “admin/)).toBeVisible();
});

test("two staff changing one list at once both succeed", async ({ browser }) => {
  const [one, two] = [await open(browser), await open(browser)];
  await Promise.all([signInStaff(one), signInStaff(two)]);
  await newClass(one, `Shared ${RUN}`);
  await two.goto(one.url());
  await Promise.all([one, two].map((page) => page.getByLabel("Find a member").fill("betty-chen@")));
  await Promise.all([one, two].map((page) => page.getByRole("button", { name: "Add Betty Chen" }).click()));
  await Promise.all([one, two].map((page) => expect(heading(page, 1)).toBeVisible()));
  await expect(alerts(two)).toHaveCount(0);
});

test("on a phone, the result of sending is in view and the counts follow the choice", async ({ page }) => {
  await signInStaff(page);
  await newClass(page, `Phone ${RUN}`);
  await add(page, "betty-chen@example.com");
  await expect(heading(page, 1)).toBeVisible();
  await page.setViewportSize({ width: 390, height: 700 });
  await page.getByRole("link", { name: "Write to this class" }).click();
  await expect(page.getByText("How it reaches 1 member")).toBeVisible();
  const picker = page.getByLabel("Who gets it");
  await picker.selectOption("PLAN:PREMIUM");
  await expect(page.getByText(/How it reaches \d+ members?$/)).toBeVisible();
  await picker.selectOption({ index: 1 + (await picker.locator("optgroup").first().locator("option").allTextContents()).findIndex((text) => text.includes(`Phone ${RUN}`)) });
  await expect(page.getByText("How it reaches 1 member")).toBeVisible();
  await write(page, `Phone news ${RUN}`);
  await expect(told(page)).toBeInViewport();
  await expect(page.getByLabel("Title")).toHaveValue("");
});

test("choosing Announcements in the menu afterwards starts afresh", async ({ page }) => {
  await signInStaff(page);
  await newClass(page, `Fresh ${RUN}`);
  await add(page, "betty-chen@example.com");
  await page.getByRole("link", { name: "Write to this class" }).click();
  await expect(choice(page)).toContainText(`Fresh ${RUN}`);
  await page.getByRole("link", { name: "Announcements", exact: true }).first().click();
  await expect(page).toHaveURL(/announcements$/);
  await expect(choice(page)).toHaveText("All members");
});

test("members and visitors can't open a class list, and it says nothing to them", async ({ browser }) => {
  const [staff, member, visitor] = [await open(browser), await open(browser), await open(browser)];
  await Promise.all([signInStaff(staff), signInMember(member, "betty-chen@example.com")]);
  await newClass(staff, `Private ${RUN}`);
  for (const page of [member, visitor]) {
    await page.goto(staff.url());
    await expect(page.getByText(`Private ${RUN}`)).toHaveCount(0);
    await expect(page).not.toHaveURL(/admin\/calendar/);
  }
  const missing = await staff.goto("/admin/calendar/nope");
  expect(missing!.status()).toBe(404);
});
