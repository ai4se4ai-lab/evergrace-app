import { expect, test, type Page } from "@playwright/test";

import { ADMIN_EMAIL, ADMIN_PASSWORD, alerts, emailTo, linkIn, newEmail, RUN, signInStaff, signUp } from "./support";

const PASSWORD = "seven quiet herons";
const shown = (page: Page) =>
  page.getByRole("button", { name: "Change your picture" }).locator("img").evaluate((img: HTMLImageElement) => img.naturalWidth);

test("a member moves to a new address, once it is confirmed", async ({ page, browser }) => {
  const old = await signUp(page);
  const next = newEmail();
  await page.goto("/account#security");
  await page.getByRole("button", { name: "Change my email" }).click();
  await page.getByLabel("Your new email address").fill(old);
  await page.getByRole("button", { name: "Send the confirmation" }).click();
  await expect(alerts(page)).toContainText("already your address");
  await page.getByLabel("Your new email address").fill(next);
  await page.getByRole("button", { name: "Send the confirmation" }).click();
  await expect(page.getByText(`Waiting for you to confirm ${next}`)).toBeVisible();
  await expect(page.getByText(`You sign in as ${old}`)).toBeVisible();
  const link = linkIn(await emailTo(next, /Confirm your new/));
  const undo = linkIn(await emailTo(old, /asked to change/));

  // Signed out, the link asks them to sign in first and then carries on.
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(link);
  await expect(visitor).toHaveURL(/\/login\?next=/);

  await page.goto(link);
  await page.getByRole("button", { name: "Confirm my new address" }).click();
  await expect(page).toHaveURL(/\/account\?email=changed/);
  await expect(page.getByRole("status")).toContainText("confirmed");
  await expect(page.getByText(next).first()).toBeVisible();
  await emailTo(old, /was changed/);

  // The old inbox can still say it was someone else.
  await visitor.goto(undo);
  await visitor.getByRole("button", { name: /Keep this address/ }).click();
  await expect(visitor.getByRole("heading", { name: "Your account is safe" })).toBeVisible();
  await page.goto("/account");
  await expect(page).toHaveURL(/\/login/);
});

test("a member adds a username and a password, and signs in with them", async ({ page, browser }) => {
  await signUp(page);
  const username = `rosa-${RUN.toLowerCase()}`;
  await page.goto("/account");
  await page.getByLabel("Your username").fill("no spaces please");
  await page.getByRole("button", { name: "Save my details" }).click();
  await expect(alerts(page)).toContainText("Use only letters");
  await expect(page.getByLabel("Your username")).toBeFocused();
  await page.getByLabel("Your username").fill(username);
  await page.getByRole("button", { name: "Save my details" }).click();
  await expect(page.getByRole("status")).toContainText("saved");
  await expect(page.getByRole("region", { name: "You", exact: true })).toContainText(`@${username}`);

  await page.getByRole("button", { name: "Add a password" }).click();
  await page.getByLabel("New password").fill(PASSWORD);
  await page.getByRole("button", { name: "Show what you typed" }).first().click();
  await expect(page.getByLabel("New password")).toHaveAttribute("type", "text");
  await page.getByLabel("Type it again").fill(PASSWORD);
  await page.getByRole("button", { name: "Save my password" }).click();
  await expect(page.getByText("Your password is saved.")).toBeVisible();

  const other = await (await browser.newContext()).newPage();
  await other.goto("/login?next=%2Faccount");
  await other.getByRole("tab", { name: "Password" }).click();
  await other.getByLabel("Your email or username").fill(username);
  await other.getByLabel("Your password").fill("not this one at all");
  await other.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(alerts(other)).toContainText("email link");
  await expect(other.getByLabel("Your email or username")).toHaveValue(username);
  await other.getByLabel("Your password").fill(PASSWORD);
  await other.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(other).toHaveURL(/\/account$/);

  // The first device shows the second one, and can sign it out.
  await page.reload();
  await page.getByRole("button", { name: /^Sign out .+, signed in on/ }).click();
  await expect(page.getByText("That device is signed out.")).toBeVisible();
  await other.goto("/account");
  await expect(other).toHaveURL(/\/login/);
});

test("a photo is cropped by keyboard, saved, swapped for a drawing, and removed", async ({ page, playwright, baseURL }) => {
  await signUp(page);
  await page.goto("/account");
  // A wide photo with a red left half and a blue right half.
  const photo = await page.evaluate(() => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 800, height: 400 });
    const context = canvas.getContext("2d")!;
    for (const [color, x] of [["#f00", 0], ["#00f", 400]] as const) {
      context.fillStyle = color;
      context.fillRect(x, 0, 400, 400);
    }
    return canvas.toDataURL("image/png").split(",")[1];
  });
  const open = () => page.getByRole("button", { name: "Change your picture" }).click();
  await open();
  const dialog = page.getByRole("dialog", { name: "Your picture" });
  const file = dialog.getByLabel("Choose a photo of yours");
  await file.setInputFiles({ name: "x.png", mimeType: "image/png", buffer: Buffer.from("not a picture") });
  await expect(dialog.getByRole("alert")).toContainText("can’t open that file");
  await file.setInputFiles({ name: "me.png", mimeType: "image/png", buffer: Buffer.from(photo, "base64") });
  await dialog.getByRole("group", { name: /^Your photo/ }).focus();
  // To the left edge of the photo and no further.
  for (let i = 0; i < 25; i += 1) await page.keyboard.press("ArrowRight");
  await dialog.getByRole("button", { name: "Save this picture" }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(() => shown(page)).toBe(512);
  const url = (await page.getByRole("button", { name: "Change your picture" }).locator("img").getAttribute("src"))!;
  const corners = await page.evaluate(async (src) => {
    const picture = await createImageBitmap(await (await fetch(src)).blob());
    const context = Object.assign(document.createElement("canvas"), { width: 512, height: 512 }).getContext("2d")!;
    context.drawImage(picture, 0, 0);
    return [20, 490].map((x) => [...context.getImageData(x, 256, 1, 1).data].slice(0, 3).map((value) => value > 128));
  }, url);
  expect(corners).toEqual([[true, false, false], [true, false, false]]);
  const visitor = await playwright.request.newContext({ baseURL });
  expect((await visitor.get(url)).status()).toBe(404);

  await open();
  await dialog.getByRole("button", { name: "Lotus" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "Your menu" }).locator("img")).toHaveAttribute("src", "/avatars/lotus.svg");
  expect((await page.request.get(url)).status()).toBe(404);
  await open();
  await dialog.getByRole("button", { name: "Remove my picture" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "Change your picture" }).locator("img")).toHaveCount(0);
});

test("staff manage their own account inside the console", async ({ page }) => {
  await signInStaff(page);
  await page.goto("/account");
  await expect(page).toHaveURL(/\/admin\/account$/);
  const name = page.getByLabel("Your name");
  const before = await name.inputValue();
  await name.fill(`Staff ${RUN}`);
  await page.getByRole("button", { name: "Save my details" }).click();
  await expect(page.getByRole("status")).toContainText("saved");
  await expect(page.getByRole("region", { name: "You", exact: true })).toContainText(`Staff ${RUN}`);
  await name.fill(before);
  await page.getByRole("button", { name: "Save my details" }).click();
  await expect(page.getByRole("region", { name: "You", exact: true })).toContainText(before);

  // Their address decides who runs the site, so it asks for the password.
  await page.getByRole("button", { name: "Change my email" }).click();
  await page.getByLabel("Your new email address").fill(newEmail());
  await page.getByLabel("Your current password").fill("not the password");
  await page.getByRole("button", { name: "Send the confirmation" }).click();
  await expect(alerts(page)).toContainText("isn’t your current password");
  await page.getByLabel("Your current password").fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Send the confirmation" }).click();
  await expect(page.getByText(/Waiting for you to confirm/)).toBeVisible();
  await page.getByRole("button", { name: "Keep my old address" }).click();
  await expect(page.getByText(`Your address is still ${ADMIN_EMAIL}`)).toBeVisible();
});
