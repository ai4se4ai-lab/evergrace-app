/**
 * Environment access with explicit fallbacks.
 *
 * Every optional integration (email, billing, video, observability) reports
 * whether it is configured so the UI can show an honest "running in local
 * mode" affordance instead of silently pretending to send an email or charge a
 * card. See docs/INTEGRATIONS.md.
 */

function optional(name: string): string | undefined {
  const value = process.env[name];
  return value && value.trim().length > 0 ? value : undefined;
}

export type SettingValues = Record<string, string>;

/**
 * What staff changed from /admin/settings, over the server's own values. On
 * `globalThis` because Next.js bundles this module more than once. Filled by
 * src/lib/settings.ts; an empty text means "turned off".
 */
const shared = globalThis as unknown as { evergraceSettings?: SettingValues };
export const changedSettings = (): SettingValues => shared.evergraceSettings ?? {};
export function applyChangedSettings(values: SettingValues): void {
  shared.evergraceSettings = values;
}

/** Older names that still work. */
const OLDER: SettingValues = {
  STRIPE_PRO_MONTHLY_PRICE_ID: "STRIPE_PRICE_MEMBER",
  STRIPE_PROPLUS_MONTHLY_PRICE_ID: "STRIPE_PRICE_PREMIUM",
};

/** The value the server was started with. */
export const originalSetting = (name: string): string | undefined =>
  optional(name) ?? (OLDER[name] ? optional(OLDER[name]) : undefined);

/** The settings that can change while the server runs. */
export function readSettings(changed: SettingValues = changedSettings()) {
  const read = (name: string) => (name in changed ? changed[name] || undefined : originalSetting(name));
  return {
    email: {
      smtpHost: read("SMTP_HOST"),
      smtpPort: Number(read("SMTP_PORT") ?? "587"),
      smtpSecure: read("SMTP_SECURE") === "true",
      smtpUser: read("SMTP_USER"),
      smtpPass: read("SMTP_PASS"),
      from: read("SMTP_FROM") ?? "hello@evergrace.example",
    },
    stripe: {
      secretKey: read("STRIPE_SECRET_KEY"),
      webhookSecret: read("STRIPE_WEBHOOK_SECRET"),
      priceMember: read("STRIPE_PRO_MONTHLY_PRICE_ID"),
      pricePremium: read("STRIPE_PROPLUS_MONTHLY_PRICE_ID"),
      // Only on the server: whoever sets it receives the secret key.
      apiBase: optional("STRIPE_API_BASE") ?? "https://api.stripe.com/v1",
    },
    billingTestMode: read("BILLING_TEST_MODE") === "true",
    mux: {
      tokenId: read("MUX_TOKEN_ID"),
      tokenSecret: read("MUX_TOKEN_SECRET"),
      webhookSecret: read("MUX_WEBHOOK_SECRET"),
      signingKeyId: read("MUX_SIGNING_KEY_ID"),
      /** Base64-encoded PEM, exactly as the Mux dashboard gives it. */
      signingKey: read("MUX_SIGNING_PRIVATE_KEY"),
    },
    sentryDsn: read("SENTRY_DSN"),
  };
}

export const env = {
  appUrl: optional("APP_URL") ?? "http://localhost:3000",
  authSecret: optional("AUTH_SECRET") ?? "evergrace-insecure-dev-secret",
  cronSecret: optional("CRON_SECRET"),
  /** Where uploaded videos, posters and images are kept in local media mode. */
  mediaRoot: optional("MEDIA_ROOT") ?? "./data/media",
  /** Runs the outbox and billing loops inside this process. */
  workerEnabled: optional("WORKER_ENABLED") !== "false",

  // Read afresh each time, because staff can change these.
  get email() {
    return readSettings().email;
  },
  get stripe() {
    return readSettings().stripe;
  },
  /** Free upgrades for trying the site out. Ignored once Stripe is set up. */
  get billingTestMode() {
    return readSettings().billingTestMode;
  },
  get mux() {
    return readSettings().mux;
  },
  get sentryDsn() {
    return readSettings().sentryDsn;
  },
  /** Where staff feedback goes. Only on the server: the key can write to the repository. */
  get github() {
    return {
      token: optional("GITHUB_PERSONAL_ACCESS_TOKEN"),
      /** `owner/name`. */
      repo: optional("FEEDBACK_GITHUB_REPO"),
      apiBase: optional("FEEDBACK_GITHUB_API_BASE") ?? "https://api.github.com",
    };
  },
};

export const isProduction = process.env.NODE_ENV === "production";

type Settings = Record<string, string | undefined>;
const missing = (settings: Settings) => Object.keys(settings).filter((name) => !settings[name]);

/** Names of the settings still needed before email can be sent. */
export function emailGaps(email: typeof env.email = env.email): string[] {
  return missing({
    SMTP_HOST: email.smtpHost,
    // A server may need no sign-in at all, but a name without a password never works.
    ...(email.smtpHost && !email.smtpUser && !email.smtpPass
      ? {}
      : { SMTP_USER: email.smtpUser, SMTP_PASS: email.smtpPass }),
  });
}

/**
 * Names of the settings still needed before anyone can pay. The webhook secret
 * counts: without it a member would pay and never get their plan.
 */
export function stripeGaps(stripe: typeof env.stripe = env.stripe): string[] {
  return missing({
    STRIPE_SECRET_KEY: stripe.secretKey,
    STRIPE_WEBHOOK_SECRET: stripe.webhookSecret,
    STRIPE_PRO_MONTHLY_PRICE_ID: stripe.priceMember,
    STRIPE_PROPLUS_MONTHLY_PRICE_ID: stripe.pricePremium,
  });
}

/** Names of the settings Mux still needs, once it has been started on. */
export function muxGaps(mux: typeof env.mux = env.mux): string[] {
  const gaps = missing({
    MUX_TOKEN_ID: mux.tokenId,
    MUX_TOKEN_SECRET: mux.tokenSecret,
    MUX_WEBHOOK_SECRET: mux.webhookSecret,
    MUX_SIGNING_KEY_ID: mux.signingKeyId,
    MUX_SIGNING_PRIVATE_KEY: mux.signingKey,
  });
  // None at all is a choice: videos are kept on this server.
  return gaps.length === 5 ? [] : gaps;
}

/** Names of the settings still needed before staff can send feedback. */
export function githubGaps(github: typeof env.github = env.github): string[] {
  return missing({ GITHUB_PERSONAL_ACCESS_TOKEN: github.token, FEEDBACK_GITHUB_REPO: github.repo });
}

export const githubConfigured = () => githubGaps().length === 0;
export const emailConfigured = () => emailGaps().length === 0;
export const stripeConfigured = () => stripeGaps().length === 0;
export const muxConfigured = () => Boolean(env.mux.tokenId && env.mux.tokenSecret);

export function validateBootEnv(input: {
  nodeEnv: string | undefined;
  databaseUrl: string | undefined;
  authSecret: string;
  cronSecret: string | undefined;
}): void {
  if (input.nodeEnv !== "production") return;

  const problems: string[] = [];
  if (!input.databaseUrl || input.databaseUrl.trim().length === 0) {
    problems.push("DATABASE_URL must be set in production.");
  }
  if (input.authSecret === "evergrace-insecure-dev-secret") {
    problems.push("AUTH_SECRET must be set in production.");
  }
  if (!input.cronSecret) {
    problems.push("CRON_SECRET must be set in production.");
  }

  if (problems.length > 0) {
    throw new Error(`Invalid production environment:\n- ${problems.join("\n- ")}`);
  }
}

// Note: this is invoked from src/instrumentation.ts's register() hook, which
// runs once at real server boot (next start / standalone server.js) — not at
// module import time, so it does not run during `next build`'s page-data
// collection phase.
