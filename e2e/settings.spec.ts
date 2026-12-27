import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { ADMIN_EMAIL, ADMIN_PASSWORD, emailTo, signInStaff } from "./support";

test("staff change the email sender, see it used, and go back", async ({ page }) => {
  await signInStaff(page);
  await page.goto("/admin/settings");
  const dialog = page.getByRole("dialog");
  const edit = page.getByRole("button", { name: "Edit Email delivery" });

  // Something that can't work is explained, and can't be confirmed.
  await edit.click();
  const sender = dialog.getByLabel("Sender");
  const original = await sender.inputValue();
  await dialog.getByLabel("Port", { exact: true }).fill("1");
  await dialog.getByRole("button", { name: "Check changes" }).click();
  await expect(dialog.getByRole("heading", { name: "This can’t be saved yet" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Confirm" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Cancel" }).click();

  await edit.click();
  await sender.fill("Changed Here <changed@evergrace.example>");
  await dialog.getByRole("button", { name: "Check changes" }).click();
  await expect(dialog.getByRole("heading", { name: "Use these settings?" })).toBeVisible();
  await expect(dialog.getByText(`A test message was sent to ${ADMIN_EMAIL}`)).toBeVisible();
  expect((await new AxeBuilder({ page }).include("[role=dialog]").analyze()).violations.map(({ id }) => id)).toEqual([]);
  expect(JSON.stringify(await emailTo(ADMIN_EMAIL, /test message/i))).toContain("check new email settings");

  await dialog.getByLabel("Your password, to confirm").fill("not it");
  await dialog.getByRole("button", { name: "Confirm" }).click();
  await expect(dialog.getByRole("alert")).toContainText("isn’t your password");
  await dialog.getByLabel("Your password, to confirm").fill(ADMIN_PASSWORD);
  await dialog.getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByRole("status")).toContainText("in use now");
  await expect(page.getByText(/Changed here by/)).toBeVisible();

  // Kept across a visit, then undone in one step.
  await page.reload();
  await page.getByRole("button", { name: "Reset everything to original" }).click();
  await expect(dialog.getByText("changed@evergrace.example")).toBeVisible();
  await dialog.getByLabel("Your password, to confirm").fill(ADMIN_PASSWORD);
  await dialog.getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByRole("status")).toContainText("original settings are back");
  await expect(page.getByText(/Changed here by/)).toHaveCount(0);
  await edit.click();
  await expect(sender).toHaveValue(original);
});
