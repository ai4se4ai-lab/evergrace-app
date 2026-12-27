import "server-only";

import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from "node:crypto";

import { prisma } from "./db";
import { applyChangedSettings, changedSettings, env, originalSetting, type SettingValues } from "./env";
import {
  fieldsOf, SETTING_GROUP_IDS, type SettingField, type SettingGroupId, type ShownField,
} from "./settings-fields";

/**
 * Settings staff change from the console. The server's own values are never
 * touched: changes are kept in the database and laid over them, so removing a
 * change always brings back exactly what the server was started with.
 */

const FIELDS = new Map(SETTING_GROUP_IDS.flatMap((id) => fieldsOf(id)).map((field) => [field.name, field]));

// --- keeping them ------------------------------------------------------------

const key = () => createHash("sha256").update(`settings:${env.authSecret}`).digest();

/** The name is bound in, so one stored value cannot be passed off as another. */
export function seal(name: string, value: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv).setAAD(Buffer.from(name));
  const body = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64");
}

export function unseal(name: string, sealed: string): string {
  const bytes = Buffer.from(sealed, "base64");
  const decipher = createDecipheriv("aes-256-gcm", key(), bytes.subarray(0, 12), { authTagLength: 16 })
    .setAAD(Buffer.from(name))
    .setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString("utf8");
}

/** Loads can overlap; one that started earlier must not undo a later one. */
const order = globalThis as unknown as { settingsAsked?: number; settingsUsed?: number; settingsSync?: boolean };

export async function loadSettings(): Promise<void> {
  const turn = (order.settingsAsked = (order.settingsAsked ?? 0) + 1);
  const rows = await prisma.setting.findMany();
  if (turn < (order.settingsUsed ?? 0)) return;
  order.settingsUsed = turn;

  const values: SettingValues = {};
  for (const { name, sealed } of rows) {
    if (!FIELDS.has(name)) continue;
    try {
      values[name] = unseal(name, sealed);
    } catch {
      // AUTH_SECRET is not the one it was saved with.
      console.error(`[settings] the saved ${name} cannot be read, so the server's own value is used.`);
    }
  }
  applyChangedSettings(values);
}

const SYNC_MS = 10_000;

/** Reads them at start, then keeps up with changes made on another instance. */
export async function startSettingsSync(): Promise<void> {
  if (order.settingsSync) return;
  order.settingsSync = true;
  const load = () => loadSettings().catch((error) => console.error("[settings] could not load:", error));
  await load();
  setInterval(load, SYNC_MS).unref();
}

/** Saves `values`, dropping any that equal the server's own. */
export async function storeSettings(values: SettingValues, changedBy: string): Promise<void> {
  await prisma.$transaction(
    Object.entries(values).map(([name, value]) => {
      if (value === tidy(FIELDS.get(name)!, originalSetting(name))) {
        return prisma.setting.deleteMany({ where: { name } });
      }
      const data = { sealed: seal(name, value), changedBy };
      return prisma.setting.upsert({ where: { name }, update: data, create: { name, ...data } });
    }),
  );
  await loadSettings();
}

// --- reading them ------------------------------------------------------------

/** One way to write each value, so that "not set" and "false" count as the same. */
export function tidy(field: SettingField, value: string | undefined): string {
  const text = (value ?? "").trim();
  return field.toggle ? String(text === "true") : text;
}

export const originalOf = (field: SettingField): string => tidy(field, originalSetting(field.name));

export function currentOf(field: SettingField): string {
  const changed = changedSettings();
  return field.name in changed ? tidy(field, changed[field.name]) : originalOf(field);
}

/** Tells whether the settings are still what they were, without revealing them. */
export function settingsStamp(): string {
  const now = [...FIELDS.values()].map((field) => [field.name, currentOf(field)]);
  return createHmac("sha256", env.authSecret).update(JSON.stringify(now)).digest("hex");
}

export type SettingGroupView = {
  id: SettingGroupId;
  fields: ShownField[];
  /** Who last changed it from the server's own values, if anyone. */
  changed: { by: string; at: Date } | null;
};

export async function getSettingGroups(): Promise<Record<SettingGroupId, SettingGroupView>> {
  await loadSettings();
  const rows = await prisma.setting.findMany({ orderBy: { changedAt: "desc" }, select: { name: true, changedBy: true, changedAt: true } });
  const views = SETTING_GROUP_IDS.map((id) => {
    const last = rows.find((row) => fieldsOf(id).some(({ name }) => name === row.name));
    const fields = fieldsOf(id).map((field) => {
      const value = currentOf(field);
      return { ...field, value: field.secret ? "" : value, present: value !== "" };
    });
    return [id, { id, fields, changed: last ? { by: last.changedBy, at: last.changedAt } : null }];
  });
  return Object.fromEntries(views);
}
