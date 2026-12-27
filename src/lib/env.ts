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

export const env = {
  appUrl: optional("APP_URL") ?? "http://localhost:3000",
  authSecret: optional("AUTH_SECRET") ?? "evergrace-insecure-dev-secret",
  cronSecret: optional("CRON_SECRET"),
  /** Where uploaded videos, posters and images are kept in local media mode. */
  mediaRoot: optional("MEDIA_ROOT") ?? "./data/media",
  /** Runs the outbox and billing loops inside this process. */
  workerEnabled: optional("WORKER_ENABLED") !== "false",

  email: {
    smtpHost: optional("SMTP_HOST"),
    smtpPort: Number(optional("SMTP_PORT") ?? "587"),
    smtpSecure: optional("SMTP_SECURE") === "true",
    smtpUser: optional("SMTP_USER"),
    smtpPass: optional("SMTP_PASS"),
    from: optional("SMTP_FROM") ?? "hello@evergrace.example",
  },
  stripe: {
    secretKey: optional("STRIPE_SECRET_KEY"),
    webhookSecret: optional("STRIPE_WEBHOOK_SECRET"),
    // The older names on the right still work.
    priceMember: optional("STRIPE_PRO_MONTHLY_PRICE_ID") ?? optional("STRIPE_PRICE_MEMBER"),
    pricePremium: optional("STRIPE_PROPLUS_MONTHLY_PRICE_ID") ?? optional("STRIPE_PRICE_PREMIUM"),
    apiBase: optional("STRIPE_API_BASE") ?? "https://api.stripe.com/v1",
  },
  /** Free upgrades for trying the site out. Ignored once Stripe is set up. */
  billingTestMode: optional("BILLING_TEST_MODE") === "true",
  mux: {
    tokenId: optional("MUX_TOKEN_ID"),
    tokenSecret: optional("MUX_TOKEN_SECRET"),
    webhookSecret: optional("MUX_WEBHOOK_SECRET"),
    signingKeyId: optional("MUX_SIGNING_KEY_ID"),
    /** Base64-encoded PEM, exactly as the Mux dashboard gives it. */
    signingKey: optional("MUX_SIGNING_PRIVATE_KEY"),
  },
  sentryDsn: optional("SENTRY_DSN"),
} as const;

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

export const emailConfigured = emailGaps().length === 0;
export const stripeConfigured = stripeGaps().length === 0;
export const muxConfigured = Boolean(env.mux.tokenId && env.mux.tokenSecret);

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
