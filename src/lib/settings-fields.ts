/** What staff can change from /admin/settings. Everything else needs a restart. */
export type SettingField = {
  /** The environment variable it stands in for. */
  name: string;
  label: string;
  hint?: string;
  /** Never sent to the browser. */
  secret?: boolean;
  /** On or off. */
  toggle?: boolean;
};

export const SETTING_GROUPS = {
  email: {
    title: "Email delivery",
    fields: [
      { name: "SMTP_HOST", label: "Mail server", hint: "For example smtp.gmail.com" },
      { name: "SMTP_PORT", label: "Port", hint: "Usually 587. Empty means 587." },
      { name: "SMTP_SECURE", label: "Encrypted from the start (port 465)", toggle: true },
      { name: "SMTP_USER", label: "Username", hint: "Empty if the server needs no sign-in" },
      { name: "SMTP_PASS", label: "Mail password", secret: true, hint: "For Gmail, an app password without its spaces" },
      { name: "SMTP_FROM", label: "Sender", hint: "An address, or: EverGrace <hello@example.com>" },
    ],
  },
  billing: {
    title: "Billing",
    fields: [
      { name: "STRIPE_SECRET_KEY", label: "Stripe secret key", secret: true, hint: "Starts with sk_ or rk_" },
      { name: "STRIPE_WEBHOOK_SECRET", label: "Stripe webhook secret", secret: true, hint: "Starts with whsec_" },
      { name: "STRIPE_PRO_MONTHLY_PRICE_ID", label: "Price of the Member plan", hint: "Starts with price_" },
      { name: "STRIPE_PROPLUS_MONTHLY_PRICE_ID", label: "Price of the Premium plan", hint: "Starts with price_" },
      { name: "BILLING_TEST_MODE", label: "Free upgrades while Stripe is not set up (testing only)", toggle: true },
    ],
  },
  video: {
    title: "Video hosting",
    fields: [
      { name: "MUX_TOKEN_ID", label: "Mux token ID" },
      { name: "MUX_TOKEN_SECRET", label: "Mux token secret", secret: true },
      { name: "MUX_WEBHOOK_SECRET", label: "Mux webhook secret", secret: true },
      { name: "MUX_SIGNING_KEY_ID", label: "Signing key ID" },
      { name: "MUX_SIGNING_PRIVATE_KEY", label: "Signing private key", secret: true, hint: "In base64, as the Mux dashboard gives it" },
    ],
  },
  errors: {
    title: "Error reporting",
    fields: [{ name: "SENTRY_DSN", label: "Sentry address (DSN)", hint: "From the project’s settings in Sentry. Empty: errors are only logged." }],
  },
} as const satisfies Record<string, { title: string; fields: readonly SettingField[] }>;

export type SettingGroupId = keyof typeof SETTING_GROUPS;
export const SETTING_GROUP_IDS = Object.keys(SETTING_GROUPS) as SettingGroupId[];
export const fieldsOf = (id: SettingGroupId): readonly SettingField[] => SETTING_GROUPS[id].fields;

/** One field as the page shows it. A secret has no `value`, only whether there is one. */
export type ShownField = SettingField & { value: string; present: boolean };

export type SettingsReview = {
  changes: { name: string; label: string; from: string; to: string }[];
  /** Reasons it cannot be saved. */
  problems: string[];
  /** What was tried and worked. */
  passed: string[];
  /** What to know before going on. */
  warnings: string[];
  /** What the settings were when this was checked. */
  stamp: string;
};
