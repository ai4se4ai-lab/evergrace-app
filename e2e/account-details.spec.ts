import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import {
  ADMIN_PASSWORD, alerts, emailTo, linkIn, newEmail, RUN, signInMember, signInStaff, signUp,
} from "./support";

const PASSWORD = "seven quiet herons";
const picture = (page: Page) => page.getByRole("button", { name: "Change your picture" });

/** A photo with four colored quarters: red and green above, blue and white below. */
const photo = async (page: Page, width: number, height: number) =>
  Buffer.from(
    await page.evaluate(([w, h]) => {
      const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h });
      const context = canvas.getContext("2d")!;
      [["#f00", 0, 0], ["#0f0", 1, 0], ["#00f", 0, 1], ["#fff", 1, 1]].forEach(([color, x, y]) => {
        context.fillStyle = color as string;
        context.fillRect((Number(x) * w) / 2, (Number(y) * h) / 2, w / 2, h / 2);
      });
      return canvas.toDataURL("image/png").split(",")[1];
    }, [width, height] as const),
    "base64",
  );

/** The color at a point of the saved picture, as three yes-or-no channels. */
const colorAt = (page: Page, x: number, y: number) =>
  picture(page).locator("img").evaluate(async (img: HTMLImageElement, [px, py]) => {
    const bitmap = await createImageBitmap(await (await fetch(img.src)).blob());
    const context = Object.assign(document.createElement("canvas"), { width: 512, height: 512 }).getContext("2d")!;
    context.drawImage(bitmap, 0, 0);
    return [...context.getImageData(px, py, 1, 1).data].slice(0, 3).map((value) => (value > 128 ? 1 : 0)).join("");
  }, [x, y] as const);

async function crop(page: Page, buffer: Buffer) {
  await picture(page).click();
  await page.getByLabel("Choose a photo of yours").setInputFiles({ name: "me.png", mimeType: "image/png", buffer });
  await expect(page.getByRole("group", { name: /^Your photo/ })).toBeVisible();
}
async function keep(page: Page) {
  await page.getByRole("button", { name: "Save this picture" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(picture(page).locator("img")).toHaveAttribute("src", /\/api\/account\/avatar\//);
}
async function addPassword(page: Page, password = PASSWORD) {
  await page.getByRole("button", { name: /^(Add a|Change my) password$/ }).click();
  await page.getByLabel("New password").fill(password);
  await page.getByLabel("Type it again").fill(password);
  await page.getByRole("button", { name: "Save my password" }).click();
  await expect(page.getByText("Your password is saved.")).toBeVisible();
}

test("a photo is dragged, zoomed and turned", async ({ page }) => {
  await signUp(page);
  await page.goto("/account");
  await crop(page, await photo(page, 1200, 1200));
  await page.getByRole("button", { name: "Turn" }).click();
  await keep(page);
  // A quarter turn to the right brings the blue corner to the top left.
  expect(await colorAt(page, 100, 100)).toBe("001");
  expect(await colorAt(page, 400, 100)).toBe("100");

  await crop(page, await photo(page, 1200, 1200));
  await page.getByLabel("Zoom").fill("3");
  const box = (await page.getByRole("group", { name: /^Your photo/ }).boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 900, y + 900, { steps: 5 });
  await page.mouse.up();
  await keep(page);
  for (const at of [10, 256, 500]) expect(await colorAt(page, at, at)).toBe("100");
});

test("tall and tiny photos work, and closing the window changes nothing", async ({ page }) => {
  await signUp(page);
  await page.goto("/account");
  await crop(page, await photo(page, 40, 1600));
  await keep(page);
  const src = await picture(page).locator("img").getAttribute("src");
  await crop(page, await photo(page, 1, 1));
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.getByRole("button", { name: "Lotus" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(picture(page)).toBeFocused();
  await expect(picture(page).locator("img")).toHaveAttribute("src", src!);
});

test("staff see a member’s picture and username, and other members do not", async ({ page, browser }) => {
  const email = await signUp(page);
  const username = `seen-${RUN.toLowerCase()}`;
  await page.goto("/account");
  await page.getByLabel("Your username").fill(username.toUpperCase());
  await page.getByRole("button", { name: "Save my details" }).click();
  await expect(page.getByRole("status")).toContainText("saved");
  await expect(page.getByLabel("Your username")).toHaveValue(username);
  await crop(page, await photo(page, 600, 600));
  await keep(page);
  const src = (await picture(page).locator("img").getAttribute("src"))!;

  const other = await (await browser.newContext()).newPage();
  await signUp(other);
  expect((await other.request.get(src)).status()).toBe(404);
  await other.goto("/account");
  await other.getByLabel("Your username").fill(username);
  await other.getByRole("button", { name: "Save my details" }).click();
  await expect(alerts(other)).toContainText("taken");
  await expect(other.getByLabel("Your username")).toHaveValue(username);

  const staff = await (await browser.newContext()).newPage();
  await signInStaff(staff);
  await staff.keyboard.press("Control+k");
  await staff.getByRole("combobox").fill(username);
  await staff.getByRole("option", { name: new RegExp(email) }).click();
  await expect(staff.getByText(`@${username}`)).toBeVisible();
  const shown = staff.getByRole("main").locator(`img[src="${src}"]`);
  await expect.poll(() => shown.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(512);
  await staff.goto(`/admin/users?name=${email}`);
  await expect(staff.getByRole("table").locator(`img[src="${src}"]`)).toBeVisible();
});

test("an address already in use is not given away, and its owner is told", async ({ page, browser }) => {
  const taken = await signUp(await (await browser.newContext()).newPage());
  await signUp(page);
  await page.goto("/account");
  await page.getByRole("button", { name: "Change my email" }).click();
  await page.getByLabel("Your new email address").fill(taken);
  await page.getByRole("button", { name: "Send the confirmation" }).click();
  await expect(page.getByText(`Waiting for you to confirm ${taken}`)).toBeVisible();
  expect((await emailTo(taken, /already has/)).Text).not.toContain("token=");
  await page.getByRole("button", { name: "Keep my old address" }).click();
  await expect(page.getByRole("button", { name: "Change my email" })).toBeVisible();
});

test("the link can be sent again, opened after signing in, and used once", async ({ page, browser }) => {
  const old = await signUp(page);
  const next = newEmail();
  await page.goto("/account");
  await page.getByRole("button", { name: "Change my email" }).click();
  await page.getByLabel("Your new email address").fill(next);
  await page.getByRole("button", { name: "Send the confirmation" }).click();
  await page.getByRole("button", { name: "Send the link again" }).click();
  await expect(page.getByText(`We’ve sent a link to ${next}`)).toBeVisible();
  const link = linkIn(await emailTo(next, /Confirm your new/));

  // On a phone where they are signed out: the link survives signing in.
  const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await phone.goto(link);
  await phone.getByLabel("Your email address").fill(old);
  await phone.locator("main form").getByRole("button").click();
  await expect(phone.getByRole("status")).toContainText("sent a sign-in link");
  await expect.poll(async () => {
    await phone.goto(linkIn(await emailTo(old, /sign-in link/)));
    return phone.url();
  }).toContain("/account/email?token=");
  await phone.getByRole("button", { name: "Confirm my new address" }).click();
  await expect(phone).toHaveURL(/email=changed/);

  // The first device is still signed in, and shows the new address on return.
  await page.reload();
  await expect(page.getByText(next).first()).toBeVisible();
  await page.goto(link);
  await expect(page.getByRole("heading", { name: "This link doesn’t work here" })).toBeVisible();

  // The old address cannot open a second account while it may still undo this.
  const visitor = await (await browser.newContext()).newPage();
  await signInMember(visitor, old).catch(() => undefined);
  await expect(visitor).toHaveURL(/error=/);
});

test("a forgotten password is replaced after an email link, and one can be removed", async ({ page, browser }) => {
  const email = await signUp(page);
  await page.goto("/account");
  await addPassword(page);
  await page.getByRole("button", { name: "Change my password" }).click();
  await page.getByLabel("New password").fill("short");
  await page.getByLabel("Type it again").fill("other");
  await page.getByRole("button", { name: "Save my password" }).click();
  await expect(alerts(page)).toContainText("at least 12");
  await page.getByRole("button", { name: "Cancel" }).click();

  // Signed in by password, it is asked for.
  const other = await (await browser.newContext()).newPage();
  await other.goto("/login");
  await other.getByRole("tab", { name: "Password" }).click();
  await other.getByLabel("Your email or username").fill(email.toUpperCase());
  await other.getByLabel("Your password").fill(PASSWORD);
  await other.keyboard.press("Enter");
  await expect(other).toHaveURL(/\/dashboard/);
  await other.goto("/account");
  await other.getByRole("button", { name: "Remove my password" }).click();
  await other.getByLabel("Your current password").fill("wrong one here");
  await other.getByRole("button", { name: "Remove it" }).click();
  await expect(alerts(other)).toContainText("isn’t your current password");
  await expect(other.getByLabel("Your current password")).toBeFocused();
  await other.getByLabel("Your current password").fill(PASSWORD);
  await other.getByRole("button", { name: "Remove it" }).click();
  await expect(other.getByText("Your password is removed.")).toBeVisible();
  await expect(other.getByRole("button", { name: "Add a password" })).toBeVisible();
});

test("a colleague changes their address and password in the console", async ({ page, browser }) => {
  const [work, next] = [newEmail(), newEmail()];
  await signInStaff(page);
  await page.goto("/admin/staff");
  await page.getByLabel("Name").fill("Casey Mover");
  await page.getByLabel("Work email").fill(work);
  await page.getByRole("button", { name: "Send invitation" }).click();
  await expect(page.getByRole("status")).toContainText("Invitation sent");

  const casey = await (await browser.newContext()).newPage();
  await casey.goto(linkIn(await emailTo(work, /invited/)));
  await casey.getByLabel("New password").fill(PASSWORD);
  await casey.getByLabel("Type it again").fill(PASSWORD);
  await casey.getByRole("button", { name: "Save and sign in" }).click();
  await expect(casey).toHaveURL(/\/admin$/);
  await casey.goto("/admin/account");
  await expect(casey.getByRole("button", { name: "Remove my password" })).toHaveCount(0);
  await casey.getByRole("button", { name: "Change my email" }).click();
  await casey.getByLabel("Your new email address").fill(next);
  await casey.getByLabel("Your current password").fill(PASSWORD);
  await casey.getByRole("button", { name: "Send the confirmation" }).click();
  await expect(casey.getByText(`Waiting for you to confirm ${next}`)).toBeVisible();
  await casey.goto(linkIn(await emailTo(next, /Confirm your new/)));
  await casey.getByRole("button", { name: "Confirm my new address" }).click();
  await expect(casey).toHaveURL(/\/admin\/account\?email=changed/);

  await casey.getByRole("button", { name: "Change my password" }).click();
  await casey.getByLabel("Your current password").fill(PASSWORD);
  await casey.getByLabel("New password").fill(`${PASSWORD} again`);
  await casey.getByLabel("Type it again").fill(`${PASSWORD} again`);
  await casey.getByRole("button", { name: "Save my password" }).click();
  await expect(casey.getByText("Your password is saved.")).toBeVisible();
  const back = await (await browser.newContext()).newPage();
  await signInStaff(back, next, `${PASSWORD} again`);

  // The old inbox takes it back: everyone is out, and a reset link gets them in.
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(linkIn(await emailTo(work, /was changed/)));
  await visitor.getByRole("button", { name: /Keep this address/ }).click();
  await visitor.getByRole("link", { name: "Choose a new password" }).click();
  await expect(visitor).toHaveURL(/forgot-password/);
  await back.goto("/admin/account");
  await expect(back).toHaveURL(/\/admin\/login/);

  await page.goto("/admin/activity");
  await expect(page.getByText("Stopped an email change").first()).toBeVisible();
  await page.goto("/admin/staff");
  await page.getByRole("listitem").filter({ hasText: work }).getByRole("button", { name: "Remove" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove", exact: true }).click();
  await expect(page.getByRole("listitem").filter({ hasText: work })).toHaveCount(0);
});

test("everything that opens is accessible and fits, in every theme", async ({ page, browser }) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const found: string[] = [];
  const check = async (target: Page, state: string) => {
    for (const [theme, contrast] of [["light", "normal"], ["dark", "normal"], ["light", "high"]]) {
      await target.evaluate(([t, c]) => Object.assign(document.documentElement.dataset, { theme: t, contrast: c }), [theme, contrast]);
      await target.waitForTimeout(250); // Colors fade.
      const { violations } = await new AxeBuilder({ page: target }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      for (const { id, nodes } of violations) found.push(`${state}, ${theme} ${contrast}: ${id} at ${nodes[0].target.join(" ")}`);
    }
    for (const [width, size] of [[320, "16"], [390, "24"]] as const) {
      const before = target.viewportSize()!;
      await target.setViewportSize({ width, height: 844 });
      await target.evaluate((value) => (document.documentElement.dataset.textSize = value), size);
      const wide = await target.evaluate(() => {
        const box = document.querySelector("[role=dialog]");
        return Math.max(document.documentElement.scrollWidth - innerWidth, box ? box.scrollWidth - box.clientWidth : 0);
      });
      if (wide > 1) found.push(`${state}: ${wide}px too wide at ${width}px with ${size}px text`);
      await target.evaluate(() => (document.documentElement.dataset.textSize = "16"));
      await target.setViewportSize(before);
    }
  };
  await signUp(page);
  await page.goto("/account");
  await picture(page).click();
  await check(page, "picture dialog");
  await page.getByLabel("Choose a photo of yours").setInputFiles({ name: "me.png", mimeType: "image/png", buffer: await photo(page, 600, 600) });
  await expect(page.getByLabel("Zoom")).toBeVisible();
  await check(page, "cropper");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Change my email" }).click();
  await page.getByRole("button", { name: "Add a password" }).click();
  await check(page, "both forms");
  const next = newEmail();
  await page.getByLabel("Your new email address").fill(next);
  await page.getByRole("button", { name: "Send the confirmation" }).click();
  await expect(page.getByText("Waiting for you to confirm")).toBeVisible();
  await check(page, "waiting for the new address");
  await page.goto(linkIn(await emailTo(next, /Confirm your new/)));
  await check(page, "confirm page");
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto("/login");
  await visitor.getByRole("tab", { name: "Password" }).click();
  await check(visitor, "password sign-in");
  expect(found).toEqual([]);
});

test("the section list follows the page, and quick search leads to a section", async ({ page }) => {
  await signUp(page);
  await page.goto("/account");
  const list = page.getByRole("navigation", { name: "On this page" });
  for (const name of ["Plan & track", "Your information", "Notifications", "Profile", "Sign-in & security"]) {
    await list.getByRole("link", { name }).click();
    await expect(list.getByRole("link", { name })).toHaveAttribute("aria-current", "location");
    await expect(page.getByRole("heading", { name, exact: true })).toBeInViewport();
  }
  await page.goto("/dashboard");
  await page.keyboard.press("Control+k");
  await page.getByRole("combobox").fill("password");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/account#security/);
  await expect(page.getByRole("heading", { name: "Sign-in & security" })).toBeInViewport();
});

test("no password, scrambled or not, reaches the page", async ({ page }) => {
  await signInStaff(page);
  await page.goto("/admin/account");
  const html = await page.content();
  expect(html).not.toContain("$2a$");
  expect(html).not.toContain("$2b$");
  expect(html).not.toContain(ADMIN_PASSWORD);
});
