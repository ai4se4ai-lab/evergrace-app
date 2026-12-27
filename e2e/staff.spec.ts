import { readFile } from "node:fs/promises";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

import { choosePlan, emailTo, linkIn, MAIL_URL, newEmail, RUN, signInStaff, signUp } from "./support";

const CLIP = path.join(__dirname, "fixtures/clip.webm");
const bell = (page: Page) => page.getByRole("button", { name: /^Notifications/ });

/** A member and a staff member, each in their own browser. */
async function both(browser: import("@playwright/test").Browser) {
  const [member, staff] = await Promise.all([
    browser.newContext().then((context) => context.newPage()),
    browser.newContext().then((context) => context.newPage()),
  ]);
  await Promise.all([signUp(member), signInStaff(staff)]);
  return { member, staff };
}

test("an uploaded video is processed, announced live and by email, and plays", async ({ browser }) => {
  test.slow();
  const { member, staff } = await both(browser);
  const email = await (async () => {
    await choosePlan(member, "Member");
    await member.getByRole("checkbox", { name: /By email/ }).check();
    await member.getByRole("button", { name: "Save my choices" }).click();
    await expect(member.getByText("Your notification choices are saved.")).toBeVisible();
    const chosen = (await member.getByText(/@example\.com/).first().textContent())!;
    await member.goto("/dashboard");
    const chip = member.getByRole("button", { name: /Safety/ }).first();
    await chip.click();
    await expect(chip).toHaveAttribute("aria-pressed", "true");
    return chosen.match(/\S+@example\.com/)![0];
  })();
  await member.goto("/about");
  await expect(bell(member)).toHaveAccessibleName("Notifications");

  const title = `Clip ${RUN}`;
  await staff.goto("/admin/videos/upload");
  await staff.getByLabel("Choose a video file").setInputFiles(CLIP);
  await staff.getByLabel("Title").fill(title);
  await staff.getByLabel("Category").selectOption({ label: "Safety" });
  await staff.getByLabel("Access level").selectOption("MEMBERS");
  await staff.getByRole("button", { name: "Create video" }).click();

  // The member's page updates by itself; nothing is reloaded.
  await expect(bell(member)).toHaveAccessibleName("Notifications (1 unread)", { timeout: 30_000 });
  await bell(member).click();
  await member.getByRole("button", { name: new RegExp(title) }).click();
  await expect(member).toHaveURL(/\/library\/clip-/);
  await member.getByRole("button", { name: "Play", exact: true }).click();
  await expect(member.getByTestId("current-time")).toHaveText("0:02", { timeout: 15_000 });
  await expect(bell(member)).toHaveAccessibleName("Notifications");

  const message = await emailTo(email, new RegExp(title));
  const [, unsubscribe] = message.Text.match(/To stop them: (\S+)/)!;
  const stranger = await (await browser.newContext()).newPage();
  await stranger.goto(unsubscribe);
  await stranger.getByRole("button", { name: "Stop these emails" }).click();
  await expect(stranger.getByRole("heading", { name: "Emails are off" })).toBeVisible();

  // A noted edit is announced too.
  await staff.goto("/admin/videos");
  await staff.getByRole("link", { name: title }).click();
  await expect(staff.getByLabel("Duration (minutes)")).toBeVisible();
  await staff.getByLabel(/Tell followers/).fill("Now with a slower start");
  await staff.getByRole("button", { name: "Save changes" }).click();
  await expect(staff.getByRole("status")).toContainText(/[1-9]\d* member\(s\) notified/);
  await member.goto("/notifications");
  await expect(member.getByText(/Now with a slower start/)).toBeVisible();
  await member.getByRole("button", { name: "Mark all read" }).click();
  await expect(member.getByRole("button", { name: "Mark all read" })).toBeHidden();

  await staff.getByRole("button", { name: "Delete video" }).click();
  await staff.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
  await expect(staff).toHaveURL(/\/admin\/videos$/);
  await expect(staff.getByRole("link", { name: title })).toHaveCount(0);
});

test("a file that is not a video fails with a reason", async ({ page }) => {
  await signInStaff(page);
  const title = `Broken ${RUN}`;
  await page.goto("/admin/videos/upload");
  await page.getByLabel("Choose a video file").setInputFiles({
    name: "broken.mp4", mimeType: "video/mp4", buffer: Buffer.from("not a video"),
  });
  await page.getByLabel("Title").fill(title);
  await page.getByRole("button", { name: "Create video" }).click();
  // The end matters: the upload page itself is /admin/videos/upload.
  await expect(page).toHaveURL(/\/admin\/videos$/);
  const row = page.getByRole("row", { name: new RegExp(title) });
  await expect(async () => {
    await page.goto("/admin/videos");
    await expect(row).toContainText("Failed", { timeout: 1_000 });
  }).toPass({ timeout: 30_000 });
  await row.getByRole("link").click();
  await expect(page.getByText("That file isn’t a video we can read.")).toBeVisible();
  await page.getByRole("button", { name: "Delete video" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
  await expect(row).toHaveCount(0);
});

test("staff give a plan, suspend and restore a member, and it is all logged", async ({ browser }) => {
  const { member, staff } = await both(browser);
  await member.goto("/account");
  const email = (await member.getByText(/@example\.com/).first().textContent())!.match(/\S+@example\.com/)![0];

  await staff.goto(`/admin/users?name=${email}`);
  await staff.getByRole("link", { name: "Eva Tester" }).click();
  await staff.getByLabel("Give a plan at no charge").selectOption("PREMIUM");
  await staff.getByRole("button", { name: "Set plan" }).click();
  await expect(staff.getByRole("status")).toContainText("now on the Premium plan");
  await member.goto("/library/the-eight-silken-breaths");
  await expect(member.getByRole("button", { name: "Play", exact: true })).toBeVisible();

  await staff.getByRole("button", { name: "Suspend access" }).click();
  await staff.getByRole("dialog").getByRole("button", { name: "Suspend" }).click();
  await expect(staff.getByRole("button", { name: "Restore access" })).toBeVisible();
  await member.goto("/account");
  await expect(member).toHaveURL(/\/login/);

  await staff.getByRole("button", { name: "Restore access" }).click();
  await staff.getByRole("dialog").getByRole("button", { name: "Restore" }).click();
  await expect(staff.getByRole("button", { name: "Suspend access" })).toBeVisible();

  await staff.goto("/admin/activity");
  for (const action of ["Set a member’s plan", "Suspended a member", "Restored a member"]) {
    await expect(staff.getByRole("row").filter({ hasText: action }).filter({ hasText: email })).toBeVisible();
  }
});

test("an announcement reaches the members of one plan", async ({ browser }) => {
  const { member, staff } = await both(browser);
  await member.goto("/dashboard");
  await staff.goto("/admin/announcements");
  const send = async (title: string, audience: RegExp) => {
    await staff.getByLabel("Title").fill(title);
    await staff.getByLabel("Message").fill("The studio is closed on Monday.");
    const choice = await staff.getByLabel("Who gets it").locator("option").filter({ hasText: audience }).getAttribute("value");
    await staff.getByLabel("Who gets it").selectOption(choice);
    await staff.getByRole("button", { name: "Send announcement" }).click();
    await expect(staff.getByRole("listitem").filter({ hasText: title })).toBeVisible();
  };
  await send(`Premium news ${RUN}`, /Premium/);
  await send(`Basic news ${RUN}`, /Basic/);
  await expect(bell(member)).toHaveAccessibleName("Notifications (1 unread)");
  await member.goto("/notifications");
  await expect(member.getByText(`Basic news ${RUN}`)).toBeVisible();
  await expect(member.getByText(`Premium news ${RUN}`)).toHaveCount(0);
});

test("an announcement reaches the people in one class, by email only where they chose it", async ({ browser }) => {
  test.slow();
  const { member, staff } = await both(browser);
  const [bellOnly, outsider] = await Promise.all([1, 2].map(() => browser.newContext().then((context) => context.newPage())));
  const [bellEmail, outsiderEmail] = [await signUp(bellOnly), await signUp(outsider)];
  await member.goto("/account");
  await expect(member.getByRole("checkbox", { name: /By email/ })).not.toBeChecked();
  await member.getByRole("checkbox", { name: /By email/ }).check();
  await member.getByRole("button", { name: "Save my choices" }).click();
  await expect(member.getByText("Your notification choices are saved.")).toBeVisible();
  const mailed = (await member.getByText(/@example\.com/).first().textContent())!.match(/\S+@example\.com/)![0];

  // A class of its own, then its people.
  const title = `Class ${RUN}`;
  await staff.goto("/admin/calendar?new=1");
  await staff.getByLabel("Title").fill(title);
  await staff.getByRole("button", { name: "Save", exact: true }).click();
  await expect(staff.getByRole("dialog")).toHaveCount(0);
  await staff.getByRole("button", { name: new RegExp(title) }).first().click();
  await staff.getByRole("link", { name: "Add people to it" }).click();
  await expect(staff.getByRole("heading", { name: title })).toBeVisible();
  await expect(staff.getByRole("link", { name: "Write to this class" })).toHaveCount(0);
  for (const [index, email] of [mailed, bellEmail].entries()) {
    await staff.getByLabel("Find a member").fill(email);
    await staff.getByRole("listitem").filter({ hasText: email }).getByRole("button", { name: /^Add/ }).click();
    await expect(staff.getByRole("heading", { name: `People in it (${index + 1})` })).toBeVisible();
  }
  await expect(staff.getByText("Notifications and email", { exact: true })).toBeVisible();
  await expect(staff.getByText("Notifications only", { exact: true })).toBeVisible();

  // The class is already chosen, and the form says how it arrives.
  await staff.getByRole("link", { name: "Write to this class" }).click();
  await expect(staff.getByLabel("Who gets it").locator("option:checked")).toContainText(`${title} (`);
  await expect(staff.getByText("How it reaches 2 members")).toBeVisible();
  await expect(staff.getByText("2 in their EverGrace notifications")).toBeVisible();
  await expect(staff.getByText("1 by email", { exact: true })).toBeVisible();
  const news = `Room change ${RUN}`;
  await staff.getByLabel("Title").fill(news);
  await staff.getByLabel("Message").fill("We meet in the garden room.");
  await staff.getByRole("button", { name: "Send announcement" }).click();
  await expect(staff.getByRole("status").filter({ hasText: "Sent." })).toHaveText("Sent. 2 in notifications, 1 by email.");
  await expect(staff.getByRole("listitem").filter({ hasText: news })).toContainText("2 in notifications · 1 by email");

  expect((await emailTo(mailed, new RegExp(news))).Text).toContain("garden room");
  for (const [page, count] of [[member, 1], [bellOnly, 1], [outsider, 0]] as const) {
    await page.goto("/notifications");
    await expect(page.getByText(news)).toHaveCount(count);
  }
  for (const address of [bellEmail, outsiderEmail]) {
    const query = encodeURIComponent(`to:"${address}" subject:"${news}"`);
    expect((await (await fetch(`${MAIL_URL}/api/v1/search?query=${query}`)).json()).messages).toEqual([]);
  }

  // Removing someone takes them off the list.
  await staff.goBack();
  await staff.getByRole("listitem").filter({ hasText: "Notifications only" }).getByRole("button", { name: /^Remove/ }).click();
  await expect(staff.getByRole("heading", { name: "People in it (1)" })).toBeVisible();
});

test("a colleague is invited, sets and resets a password, and is removed", async ({ browser }) => {
  test.slow();
  const staff = await (await browser.newContext()).newPage();
  await signInStaff(staff);
  const email = newEmail();
  await staff.goto("/admin/staff");
  await staff.getByLabel("Name").fill("Colleague Tester");
  await staff.getByLabel("Work email").fill(email);
  await staff.getByRole("button", { name: "Send invitation" }).click();
  await expect(staff.getByRole("status")).toContainText("Invitation sent");

  const colleague = await (await browser.newContext()).newPage();
  const setPassword = async (subject: RegExp, password: string) => {
    await colleague.goto(linkIn(await emailTo(email, subject)));
    await colleague.getByLabel("New password").fill(password);
    await colleague.getByLabel("Type it again").fill(password);
    await colleague.locator("form button[type=submit]").click();
    await expect(colleague).toHaveURL(/\/admin$/);
  };
  await setPassword(/invited/, "first-long-password");

  await colleague.context().clearCookies();
  await colleague.goto("/admin/forgot-password");
  await colleague.getByLabel("Work email").fill(email);
  await colleague.locator("form button[type=submit]").click();
  await expect(colleague.getByRole("status")).toContainText("If that address belongs");
  await setPassword(/Reset/, "second-long-password");
  await colleague.context().clearCookies();
  await signInStaff(colleague, email, "second-long-password");

  await staff.goto("/admin/staff");
  await staff.getByRole("listitem").filter({ hasText: email }).getByRole("button", { name: "Remove" }).click();
  await staff.getByRole("dialog").getByRole("button", { name: "Remove" }).click();
  await expect(staff.getByRole("listitem").filter({ hasText: email })).toHaveCount(0);
  await colleague.goto("/admin/reports");
  await expect(colleague).toHaveURL(/\/admin\/login/);
});

test("reports download as the file they claim to be, with the filter applied", async ({ page }) => {
  await signInStaff(page);
  await page.goto("/admin/reports?name=Margaret");
  const save = async (name: string) => {
    const download = page.waitForEvent("download");
    await page.getByRole("link", { name }).click();
    return readFile(await (await download).path());
  };
  expect((await save("Download PDF")).subarray(0, 5).toString()).toBe("%PDF-");
  const csv = (await save("Download CSV")).toString("utf8");
  expect(csv).toContain("Margaret Ellison");
  expect(csv).not.toContain("Harold Weiss");
});

test("videos in a level can be reordered", async ({ page }) => {
  await signInStaff(page);
  await page.goto("/admin/videos/levels");
  const level = page.getByRole("listitem").filter({ hasText: "Level 0 — Foundations" }).first();
  const reorder = async (direction: "later" | "earlier") => {
    await level.getByRole("button", { name: "Edit" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: `Move Seated Balance & Breathing ${direction}` }).click();
    await dialog.locator('button[type="submit"]').click();
    await expect(dialog).toBeHidden();
  };
  const first = async () => {
    await page.goto("/library");
    return page.getByRole("article").first().getByRole("heading").textContent();
  };
  await reorder("later");
  expect(await first()).toContain("Soft Hands");
  await page.goto("/admin/videos/levels");
  await reorder("earlier");
  expect(await first()).toContain("Seated Balance");
});
