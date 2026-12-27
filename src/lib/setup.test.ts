import { describe, expect, it } from "vitest";

import { emailGaps, muxGaps, stripeGaps } from "./env";
import { emailFailureNotice } from "./setup";

const mail = { smtpHost: undefined, smtpPort: 587, smtpSecure: false, smtpUser: undefined, smtpPass: undefined, from: "" };

describe("missing settings", () => {
  it("accepts a mail server without sign-in, but not a name without a password", () => {
    expect(emailGaps(mail)).toEqual(["SMTP_HOST", "SMTP_USER", "SMTP_PASS"]);
    expect(emailGaps({ ...mail, smtpHost: "mail" })).toEqual([]);
    expect(emailGaps({ ...mail, smtpHost: "mail", smtpUser: "me" })).toEqual(["SMTP_PASS"]);
  });

  it("needs all four Stripe settings", () => {
    const stripe = { secretKey: "k", webhookSecret: undefined, priceMember: "a", pricePremium: "b", apiBase: "" };
    expect(stripeGaps(stripe)).toEqual(["STRIPE_WEBHOOK_SECRET"]);
    expect(stripeGaps({ ...stripe, webhookSecret: "w" })).toEqual([]);
  });

  it("treats Mux as optional until it is started on", () => {
    const mux = { tokenId: undefined, tokenSecret: undefined, webhookSecret: undefined, signingKeyId: undefined, signingKey: undefined };
    expect(muxGaps(mux)).toEqual([]);
    expect(muxGaps({ ...mux, tokenId: "x" })).toHaveLength(4);
  });
});

it("blames the settings only when they are at fault", () => {
  expect(emailFailureNotice({ code: "EAUTH" })).not.toBeNull();
  expect(emailFailureNotice({ code: "EDNS" })).not.toBeNull();
  expect(emailFailureNotice({ code: "ETIMEDOUT" })).toBeNull();
  expect(emailFailureNotice(null)).toBeNull();
});
