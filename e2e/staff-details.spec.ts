import { expect, test, type Page } from "@playwright/test";

import { ADMIN_EMAIL, alerts, RUN, signInStaff } from "./support";

// A real 1×1 PNG.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
const row = (page: Page, text: string) => page.getByRole("listitem").filter({ hasText: text }).first();
const confirm = async (page: Page, name: string) => {
  await page.getByRole("dialog").getByRole("button", { name, exact: true }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
};

test("a mistyped password keeps the email address", async ({ page }) => {
  await page.goto("/admin/login");
  await page.getByLabel("Work email").fill(ADMIN_EMAIL);
  await page.getByLabel("Password").fill("not the password");
  await page.getByRole("button", { name: "Sign in to admin" }).click();
  await expect(alerts(page)).toBeVisible();
  await expect(page.getByLabel("Work email")).toHaveValue(ADMIN_EMAIL);
});

test.describe("signed in", () => {
  test.beforeEach(async ({ page }) => signInStaff(page));

  test("a level is created with videos, edited, moved and removed", async ({ page }) => {
    const name = `Rung ${RUN}`;
    await page.goto("/admin/videos/levels");
    await page.getByRole("button", { name: /New level|Add level|level/i }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Level name").fill(name);
    await dialog.getByLabel("Description").fill("Made by the browser tests.");
    await dialog.getByRole("button", { name: "Save level" }).click();
    await expect(dialog).toBeHidden();
    await expect(row(page, name)).toBeVisible();

    await row(page, name).getByRole("button", { name: "Edit" }).click();
    await dialog.getByLabel("Level name").fill(`${name} renamed`);
    await dialog.getByRole("button", { name: "Save level" }).click();
    await expect(dialog).toBeHidden();
    await expect(row(page, `${name} renamed`)).toBeVisible();

    const down = page.getByRole("button", { name: `Move ${name} renamed down` });
    await expect(down).toBeDisabled();
    await page.getByRole("button", { name: `Move ${name} renamed up` }).click();
    await expect(down).toBeEnabled();

    await row(page, `${name} renamed`).getByRole("button", { name: "Remove" }).click();
    await confirm(page, "Remove");
    await expect(page.getByRole("button", { name: `Move ${name} renamed up` })).toHaveCount(0);
  });

  test("a post is written with a picture, corrected, and shown", async ({ page }) => {
    const title = `Picture ${RUN}`;
    await page.goto("/admin/content/blog");
    await page.getByRole("button", { name: "New post" }).click();
    const dialog = page.getByRole("dialog");
    const file = dialog.getByLabel("Choose a file for picture (optional)");
    await file.setInputFiles({ name: "note.png", mimeType: "image/png", buffer: Buffer.from("not a picture") });
    await expect(dialog.getByText(/PNG|picture|image/i).last()).toBeVisible();
    await expect(dialog.getByRole("textbox", { name: "Picture (optional)" })).toHaveValue("");
    await file.setInputFiles({ name: "dot.png", mimeType: "image/png", buffer: PNG });
    await expect(dialog.getByRole("textbox", { name: "Picture (optional)" })).toHaveValue(/^\/api\/images\//);

    await dialog.getByLabel("Title").fill(title);
    await dialog.getByLabel("Category").fill("Balance");
    await dialog.getByLabel("Excerpt").fill("A short excerpt for the test.");
    await dialog.getByLabel("Body").fill("Too short");
    await dialog.getByRole("button", { name: "Publish post" }).click();
    await expect(dialog.getByRole("alert")).toContainText("needs a body");
    await expect(dialog.getByLabel("Title")).toHaveValue(title);
    await dialog.getByLabel("Body").fill("**First.** This body is long enough to be accepted by the form.\n\n<b>Second</b> paragraph.");
    await dialog.getByRole("button", { name: "Publish post" }).click();
    await expect(dialog).toBeHidden();

    await page.goto(`/blog/picture-${RUN.toLowerCase()}`);
    await expect(page.locator("strong", { hasText: "First." })).toBeVisible();
    await expect(page.getByText("<b>Second</b> paragraph.")).toBeVisible();
    const picture = page.getByRole("main").locator("img");
    await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1);

    // The address stays when the title changes.
    await page.goto("/admin/content/blog");
    await row(page, title).getByRole("button", { name: "Edit" }).click();
    await dialog.getByLabel("Title").fill(`${title} corrected`);
    await dialog.getByRole("button", { name: /Save/ }).click();
    await expect(dialog).toBeHidden();
    await page.goto(`/blog/picture-${RUN.toLowerCase()}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(`${title} corrected`);
    await page.goto("/admin/content/blog");
    await row(page, title).getByRole("button", { name: "Delete" }).click();
    await confirm(page, "Delete");
  });

  test("a video that is already online is added as a draft and edited", async ({ page, playwright, baseURL }) => {
    const title = `Linked ${RUN}`;
    await page.goto("/admin/videos/upload");
    await page.getByRole("button", { name: "Create video" }).click();
    await page.getByLabel("Title").fill(title);
    await page.getByRole("button", { name: "Create video" }).click();
    await expect(alerts(page)).toContainText("Choose a video file");
    await expect(page.getByLabel("Title")).toHaveValue(title);

    await page.getByLabel("It’s already online").check();
    await page.getByLabel("Address of the video file").fill("https://example.com/session.mp4");
    await page.getByLabel("Early access until (optional)").fill("2030-01-31");
    await page.getByLabel(/Publish as soon as/).uncheck();
    await page.getByRole("button", { name: "Create video" }).click();
    await expect(page).toHaveURL(/\/admin\/videos$/);
    const listed = page.getByRole("row", { name: new RegExp(title) });
    await expect(listed.getByLabel(/status/i)).toHaveValue("DRAFT");
    const visitor = await playwright.request.newContext({ baseURL });
    expect((await visitor.get(`/library/linked-${RUN.toLowerCase()}`)).status()).toBe(404);

    await listed.getByRole("link", { name: title }).click();
    await expect(page.getByLabel(/Early access until/)).toHaveValue("2030-01-31");
    await page.getByLabel("Title").fill("No");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(alerts(page)).toContainText("Give the video a title");
    await expect(page.getByLabel("Title")).toHaveValue("No");
    await page.getByLabel("Title").fill(`${title} two`);
    await page.getByLabel("Stance").selectOption({ label: "Seated" });
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByRole("status")).toContainText("Saved");
    await page.reload();
    await expect(page.getByLabel("Title")).toHaveValue(`${title} two`);

    // The roadmap: chapters and lessons are named, corrected and moved.
    await page.getByLabel("New chapter").fill("Week one");
    await page.getByRole("button", { name: "Add chapter" }).click();
    await page.getByRole("button", { name: "Rename" }).click();
    await page.getByLabel("Chapter title").fill("Week 1");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Week 1" })).toBeVisible();
    for (const lesson of ["Brething", "Balance"]) {
      await page.getByLabel("New lesson").fill(lesson);
      await page.getByRole("button", { name: "Add", exact: true }).click();
      await expect(page.getByRole("button", { name: `Move ${lesson} up` })).toBeVisible();
    }
    await page.getByRole("button", { name: "Move Balance up" }).click();
    await expect(page.getByRole("button", { name: "Move Balance up" })).toBeDisabled();
    await page.getByRole("button", { name: "Edit Brething" }).click();
    await page.getByLabel("Lesson title").fill("Breathing");
    await page.getByLabel("Lesson minutes").fill("9");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("button", { name: "Move Breathing down" })).toBeDisabled();
    await expect(page.getByText("9 min")).toBeVisible();

    await page.getByRole("button", { name: "Delete video" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/videos$/);
  });

  test("the roster filters, clears, and survives odd addresses", async ({ page }) => {
    await page.goto("/admin/users");
    const people = page.getByRole("table").getByRole("link");
    const all = await people.count();
    await page.getByLabel("Plan").selectOption("PREMIUM");
    await page.getByLabel("Min age").fill("70");
    await page.getByRole("button", { name: "Apply filters" }).click();
    await expect(page).toHaveURL(/plan=PREMIUM/);
    expect(await people.count()).toBeLessThan(all);
    await page.getByRole("link", { name: "Clear", exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/users$/);
    await expect(people).toHaveCount(all);
    await expect(page.getByLabel("Plan")).toHaveValue("");
    await expect(page.getByLabel("Min age")).toHaveValue("");
    await page.goto("/admin/users?name=nobody-at-all");
    await expect(page.getByText("No members match those filters.")).toBeVisible();
    for (const path of ["/admin/users?ageMin=x&plan=NO", "/admin/reports?track=NO&name=a&name=b"]) {
      expect((await page.goto(path))!.status(), path).toBe(200);
    }
    for (const path of ["/admin/users/nope", "/admin/videos/nope"]) {
      expect((await page.goto(path))!.status(), path).toBe(404);
    }
  });

  test("names of focus areas, instructors and colleagues can be corrected", async ({ page }) => {
    for (const [path, button] of [["categories", "New focus area"], ["masters", "New instructor"]] as const) {
      const name = `Name ${RUN}`;
      await page.goto(`/admin/content/${path}`);
      await page.getByRole("button", { name: button }).click();
      const dialog = page.getByRole("dialog");
      await dialog.getByLabel("Name").fill(name);
      await dialog.getByRole("button", { name: "Save" }).click();
      await expect(dialog).toBeHidden();
      await row(page, name).getByRole("button", { name: "Edit" }).click();
      await dialog.getByLabel("Name").fill(`${name} fixed`);
      await dialog.getByRole("button", { name: "Save" }).click();
      await expect(dialog).toBeHidden();
      await expect(row(page, `${name} fixed`)).toBeVisible();
      await row(page, name).getByRole("button", { name: "Delete" }).click();
      await confirm(page, "Delete");
      await expect(row(page, `${name} fixed`)).toHaveCount(0);
    }
    await page.goto("/admin/content/team");
    const person = page.getByRole("listitem").filter({ has: page.getByRole("button", { name: "Edit" }) }).first();
    await person.getByRole("button", { name: "Edit" }).click();
    const role = page.getByRole("dialog").getByLabel("Role");
    const before = await role.inputValue();
    await role.fill(`${before} ${RUN}`);
    await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("dialog")).toBeHidden();
    await page.goto("/about");
    await expect(page.getByText(`${before} ${RUN}`)).toBeVisible();
    await page.goto("/admin/content/team");
    await person.getByRole("button", { name: "Edit" }).click();
    await role.fill(before);
    await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("dialog")).toBeHidden();
  });

  test("two clicks on a button save once", async ({ page }) => {
    const name = `Twice ${RUN}`;
    await page.goto("/admin/content/masters");
    await page.getByRole("button", { name: "New instructor" }).click();
    await page.getByRole("dialog").getByLabel("Name").fill(name);
    await page.getByRole("dialog").getByRole("button", { name: "Save" }).dblclick();
    await expect(page.getByRole("dialog")).toBeHidden();
    await page.reload();
    const made = page.getByRole("button", { name: "Edit" }).filter({ visible: true });
    await expect(made.first()).toBeVisible();
    const rows = page.getByRole("listitem").filter({ hasText: name });
    expect(await rows.count()).toBe(1);
    await rows.first().getByRole("button", { name: "Delete" }).click();
    await confirm(page, "Delete");
  });
});
