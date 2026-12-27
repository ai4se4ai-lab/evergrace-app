"use server";

import { revalidatePath } from "next/cache";

import { audit } from "@/lib/audit";
import { requireAdmin, verifyAdminCredentials } from "@/lib/auth";
import { isLimited, withinLimit } from "@/lib/rate-limit";
import { loadSettings, storeSettings } from "@/lib/settings";
import { plannedValues, reviewSettings } from "@/lib/settings-check";
import { SETTING_GROUPS, type SettingsReview } from "@/lib/settings-fields";
import { settingsRequestSchema } from "@/lib/validation";

import type { AdminResult } from "./admin";

const QUARTER_HOUR = 900;
const CHECKS = 30;
const WRONG_PASSWORDS = 5;

/** Tries new settings out and says what would change. Saves nothing. */
export async function checkSettings(input: unknown): Promise<{ ok: true; review: SettingsReview } | { ok: false; message: string }> {
  const staff = await requireAdmin();
  const parsed = settingsRequestSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  // Each check calls other services and may send a message.
  if (!(await withinLimit(`settings-check:${staff.id}`, CHECKS, QUARTER_HOUR))) {
    return { ok: false, message: "That’s a lot of checks. Please wait a few minutes." };
  }
  await loadSettings();
  return { ok: true, review: await reviewSettings(parsed.data, staff.email) };
}

/**
 * Saves settings that were checked and confirmed. They decide where sign-in
 * links and payments go, so an unlocked computer is not enough: the password is
 * asked for again. The check is repeated, as this can be called without it.
 */
export async function saveSettings(input: unknown, confirmation: { stamp: string; password: string }): Promise<AdminResult> {
  const staff = await requireAdmin();
  const parsed = settingsRequestSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };

  const attempts = `settings-password:${staff.id}`;
  if (await isLimited(attempts, WRONG_PASSWORDS, QUARTER_HOUR)) {
    return { ok: false, message: "Too many wrong passwords. Please wait 15 minutes." };
  }
  const { ok } = await verifyAdminCredentials(staff.email, String(confirmation?.password ?? ""));
  if (!ok) {
    await withinLimit(attempts, WRONG_PASSWORDS, QUARTER_HOUR);
    return { ok: false, message: "That isn’t your password. Nothing was changed." };
  }

  await loadSettings();
  const review = await reviewSettings(parsed.data);
  if (review.stamp !== confirmation.stamp) {
    return { ok: false, message: "Someone changed the settings meanwhile. Go back and check again." };
  }
  if (review.problems.length > 0) return { ok: false, message: review.problems[0] };

  const { groups, action } = parsed.data;
  await storeSettings(plannedValues(parsed.data), staff.email);
  // Names only. The values may be secrets.
  await audit(
    staff,
    action === "original" ? "Went back to the original settings" : action === "off" ? "Turned off a service" : "Changed settings",
    groups.map((id) => SETTING_GROUPS[id].title).join(", "),
    review.changes.map(({ name }) => name).join(", "),
  );
  revalidatePath("/", "layout");
  return {
    ok: true,
    message: action === "original" ? "The original settings are back in use." : action === "off" ? "Turned off." : "Saved, and in use now.",
  };
}
