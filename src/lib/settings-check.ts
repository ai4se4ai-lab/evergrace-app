import "server-only";

import { prisma } from "./db";
import { PLAN_LABEL, PLAN_PRICE } from "./domain";
import { changedSettings, emailGaps, muxGaps, readSettings, stripeGaps, type SettingValues } from "./env";
import { reportError } from "./error-reporting";
import { mailServer } from "./mail";
import { muxToken } from "./media";
import { currentOf, originalOf, settingsStamp, tidy } from "./settings";
import { fieldsOf, SETTING_GROUPS, type SettingField, type SettingGroupId, type SettingsReview } from "./settings-fields";

/**
 * Tries settings out before they are used. Nothing here saves anything. Replies
 * from the other service are never shown, only what they mean.
 */

export type SettingsRequest = {
  groups: SettingGroupId[];
  /** `original` returns to the server's own values. */
  action: "change" | "off" | "original";
  /** For `change`. A secret left empty stays as it is. */
  values: Record<string, string>;
};

type Settings = ReturnType<typeof readSettings>;
type Findings = Pick<SettingsReview, "problems" | "passed" | "warnings">;

const WAIT_MS = 8_000;
const ask = (url: string, headers: HeadersInit) => fetch(url, { headers, signal: AbortSignal.timeout(WAIT_MS), redirect: "error" });

/** What every setting would become. */
export function plannedValues({ groups, action, values }: SettingsRequest): SettingValues {
  const next: SettingValues = {};
  for (const field of groups.flatMap((id) => fieldsOf(id))) {
    const typed = tidy(field, values[field.name]);
    next[field.name] =
      action === "original" ? originalOf(field)
      : action === "off" ? tidy(field, "")
      : field.secret && !typed ? currentOf(field)
      : typed;
  }
  // Without a username the password is of no use.
  if (action === "change" && groups.includes("email") && !next.SMTP_USER && !values.SMTP_PASS?.trim()) next.SMTP_PASS = "";
  return next;
}

const shown = (field: SettingField, value: string, isNew: boolean) =>
  !value ? "Empty"
  : field.toggle ? (value === "true" ? "On" : "Off")
  : field.secret ? (isNew ? "A new value" : "The saved value")
  : value;

/** @param testAddress where to send a real message, when the mail server is to be tried fully */
export async function reviewSettings(request: SettingsRequest, testAddress?: string): Promise<SettingsReview> {
  const next = plannedValues(request);
  const found: Findings = { problems: [], passed: [], warnings: [] };
  const fields = request.groups.flatMap((id) => fieldsOf(id));
  const changes = fields
    .filter((field) => currentOf(field) !== next[field.name])
    .map((field) => ({
      name: field.name,
      label: field.label,
      from: shown(field, currentOf(field), false),
      to: request.action === "original" && field.secret && next[field.name] ? "The original value" : shown(field, next[field.name], true),
    }));
  const review = () => ({ changes, ...found, stamp: settingsStamp() });
  if (changes.length === 0) {
    found.problems.push("Nothing would change.");
    return review();
  }

  const altered = new Set(changes.map(({ name }) => name));
  const settings = readSettings({ ...changedSettings(), ...next });
  for (const id of request.groups.filter((group) => fieldsOf(group).some(({ name }) => altered.has(name)))) {
    const result: Findings = { problems: [], passed: [], warnings: [] };
    if (id === "email") await checkEmail(settings, request, altered, result, testAddress);
    if (id === "billing") await checkBilling(settings, altered, result);
    if (id === "video") await checkVideo(settings, altered, result);
    if (id === "errors") await checkErrors(settings, result);
    if (request.action === "original") {
      // Going back is the way out of trouble, so it is never refused.
      result.warnings.unshift(...result.problems.splice(0).map((problem) => `${SETTING_GROUPS[id].title}, as it was originally: ${problem}`));
    }
    for (const part of ["problems", "passed", "warnings"] as const) found[part].push(...result[part]);
  }
  return review();
}

const missing = (names: string[], id: SettingGroupId) =>
  `Still needed: ${names.map((name) => fieldsOf(id).find((field) => field.name === name)?.label ?? name).join(", ")}.`;

const ADDRESS = /^(?:[^<>]*<[^\s<>@]+@[^\s<>@]+>|[^\s<>@]+@[^\s<>@]+)$/;

async function checkEmail({ email }: Settings, request: SettingsRequest, altered: Set<string>, found: Findings, testAddress?: string) {
  if (!email.smtpHost) {
    if (email.smtpUser || email.smtpPass) found.problems.push(missing(["SMTP_HOST"], "email"));
    else found.warnings.push("Email will be off. Members can’t get sign-in links until it is set up again.");
    return;
  }
  if (!/^[\w.:-]+$/.test(email.smtpHost)) found.problems.push("The mail server should be a name such as smtp.example.com, with nothing around it.");
  if (!Number.isInteger(email.smtpPort) || email.smtpPort < 1 || email.smtpPort > 65535) found.problems.push("The port should be a number from 1 to 65535.");
  if (!ADDRESS.test(email.from)) found.problems.push("The sender should be an email address, or a name followed by <address>.");
  const gaps = emailGaps(email);
  if (gaps.length > 0) found.problems.push(missing(gaps, "email"));
  // Otherwise anyone at this screen could have the saved password sent to a server of their own.
  else if (request.action === "change" && altered.has("SMTP_HOST") && email.smtpPass && !request.values.SMTP_PASS?.trim()) {
    found.problems.push("Type the mail password again, because the mail server is a different one.");
  }
  if (found.problems.length > 0) return;

  const server = mailServer(email, { connectionTimeout: WAIT_MS, greetingTimeout: WAIT_MS, socketTimeout: WAIT_MS });
  try {
    await server.verify();
    found.passed.push(email.smtpUser ? "The mail server accepted the username and password." : "The mail server answered.");
  } catch (error) {
    found.problems.push(mailProblem(error));
    return;
  }
  if (!testAddress) return;
  try {
    await server.sendMail({
      from: email.from,
      to: testAddress,
      subject: "EverGrace test message",
      text: "This message was sent to check new email settings for EverGrace. If you can read it, they work. Nothing has been changed yet.",
    });
    found.passed.push(`A test message was sent to ${testAddress}. Make sure it arrives before you go on.`);
  } catch {
    found.problems.push(`The mail server refused to send from ${email.from}. Check the sender.`);
  }
}

function mailProblem(error: unknown): string {
  const { code = "", message = "" } = error as { code?: string; message?: string };
  if (code === "EAUTH" || code === "ENOAUTH") return "The mail server refused that username or password.";
  if (code === "EDNS" || code === "ENOTFOUND") return "There is no mail server with that name.";
  if (/wrong version number|SSL|TLS/i.test(message)) return "The encryption doesn’t match the port. Port 465 is encrypted from the start; 587 is not.";
  return "The mail server didn’t answer. Check its name, the port and the encryption.";
}

async function checkBilling(settings: Settings, altered: Set<string>, found: Findings) {
  const { stripe, billingTestMode } = settings;
  const paying = await prisma.subscription.count({ where: { provider: "stripe", status: { not: "CANCELED" } } });
  const gaps = stripeGaps(stripe);

  if (gaps.length === 4) {
    if (paying > 0) found.warnings.push(`${paying} ${paying === 1 ? "member pays" : "members pay"} through Stripe now. Stripe will keep charging them, but this site will no longer hear about it.`);
    found.warnings.push(
      billingTestMode
        ? "Anyone will be able to move to a paid plan without paying."
        : "Nobody will be able to move to a paid plan.",
    );
    return;
  }
  if (gaps.length > 0) return void found.problems.push(missing(gaps, "billing"));
  if (!/^[sr]k_/.test(stripe.secretKey!)) found.problems.push("The Stripe secret key should start with sk_ or rk_.");
  if (!stripe.webhookSecret!.startsWith("whsec_")) found.problems.push("The Stripe webhook secret should start with whsec_.");
  if (stripe.priceMember === stripe.pricePremium) found.problems.push("The two plans have the same price ID.");
  if (found.problems.length > 0) return;

  for (const [plan, id] of [["MEMBER", stripe.priceMember!], ["PREMIUM", stripe.pricePremium!]] as const) {
    const label = PLAN_LABEL[plan];
    try {
      const response = await ask(`${stripe.apiBase}/prices/${encodeURIComponent(id)}`, { Authorization: `Bearer ${stripe.secretKey}` });
      if (response.status === 401) return void found.problems.push("Stripe refused the secret key.");
      if (response.status === 403) return void found.problems.push("This Stripe key isn’t allowed to read prices, so they can’t be checked.");
      if (response.status === 404) {
        found.problems.push(`Stripe has no such price for the ${label} plan. Prices made in test mode need a test key.`);
        continue;
      }
      if (!response.ok) throw new Error(`Stripe answered ${response.status}.`);
      const price = (await response.json()) as { active?: boolean; unit_amount?: number | null; currency?: string; recurring?: { interval?: string; interval_count?: number } | null };
      if (!price.active) found.problems.push(`The price for the ${label} plan has been archived in Stripe.`);
      else if (price.recurring?.interval !== "month" || (price.recurring.interval_count ?? 1) !== 1) {
        found.problems.push(`The price for the ${label} plan isn’t charged once a month.`);
      } else {
        found.passed.push(`Stripe knows the price for the ${label} plan.`);
        const amount = (price.unit_amount ?? 0) / 100;
        const charge = `${amount.toFixed(2)} ${(price.currency ?? "").toUpperCase()}`;
        if (`$${amount} / mo` !== PLAN_PRICE[plan]) {
          found.warnings.push(`Stripe will charge ${charge} for the ${label} plan, but this site says ${PLAN_PRICE[plan]}.`);
        }
      }
    } catch {
      return void found.problems.push("Stripe didn’t answer. Try again in a moment.");
    }
  }
  if (found.problems.length > 0) return;
  if (stripe.secretKey!.includes("_test_")) found.warnings.push("This is a Stripe test key: no real money will be taken.");
  if (altered.has("STRIPE_WEBHOOK_SECRET")) {
    found.warnings.push("The webhook secret can’t be tried from here. After saving, send a test event from Stripe: if the secret is wrong, members pay without getting their plan.");
  }
  if (paying > 0 && [...altered].some((name) => name.includes("PRICE") || name === "STRIPE_SECRET_KEY")) {
    found.warnings.push(`${paying} ${paying === 1 ? "member pays" : "members pay"} through the current Stripe settings. If these are for another account or other prices, changes to those plans won’t be recognised.`);
  }
}

async function checkVideo({ mux }: Settings, altered: Set<string>, found: Findings) {
  const hosted = await prisma.video.count({ where: { muxPlaybackId: { not: null } } });
  const gaps = muxGaps(mux);
  if (gaps.length > 0) return void found.problems.push(missing(gaps, "video"));
  if (!mux.tokenId) {
    found.warnings.push("New videos will be kept and processed on this server.");
    if (hosted > 0) found.warnings.push(`${hosted} ${hosted === 1 ? "video is" : "videos are"} on Mux now and won’t play.`);
    return;
  }
  try {
    muxToken("check", "v", mux);
    found.passed.push("The signing key can be read.");
  } catch {
    found.problems.push("The signing private key can’t be read. Copy it again from Mux, in base64.");
  }

  const headers = { Authorization: `Basic ${Buffer.from(`${mux.tokenId}:${mux.tokenSecret}`).toString("base64")}` };
  try {
    const response = await ask("https://api.mux.com/video/v1/uploads?limit=1", headers);
    if (response.ok) found.passed.push("Mux accepted the token.");
    else if (response.status === 401 || response.status === 403) found.problems.push("Mux refused the token, or it isn’t allowed to handle videos.");
    else found.problems.push("Mux didn’t answer as expected. Try again in a moment.");
  } catch {
    found.problems.push("Mux didn’t answer. Try again in a moment.");
  }
  if (found.problems.length > 0) return;
  if (altered.has("MUX_WEBHOOK_SECRET")) {
    found.warnings.push("The webhook secret can’t be tried from here. If it is wrong, uploaded videos never become ready, so upload a short one after saving.");
  }
  if (altered.has("MUX_SIGNING_KEY_ID") || altered.has("MUX_SIGNING_PRIVATE_KEY")) {
    found.warnings.push("Whether the signing key belongs to this Mux account can’t be tried from here. Play a video that is on Mux after saving.");
  }
  if (hosted > 0 && altered.has("MUX_TOKEN_ID")) {
    found.warnings.push(`${hosted} ${hosted === 1 ? "video is" : "videos are"} on Mux now. If this is another account, they won’t play.`);
  }
}

async function checkErrors({ sentryDsn }: Settings, found: Findings) {
  if (!sentryDsn) return void found.warnings.push("Nobody will be alerted when a member hits an error.");
  const url = URL.canParse(sentryDsn) ? new URL(sentryDsn) : null;
  if (!url || !/^https?:$/.test(url.protocol) || !url.username || url.pathname.length < 2) {
    return void found.problems.push("That isn’t a Sentry address. It looks like https://key@name.ingest.sentry.io/123.");
  }
  if (await reportError(new Error("Test from the EverGrace settings page"), "settings check", sentryDsn)) {
    found.passed.push("Sentry accepted a test error.");
  } else {
    found.problems.push("Sentry didn’t accept a test error. Check the address.");
  }
}
