import nodemailer from "nodemailer";

import { LOGO_CID, LOGO_PNG_BASE64 } from "./email-logo";
import { renderEmail } from "./email-template";
import { emailConfigured, env } from "./env";

export type OutboundEmail = {
  to: string;
  subject: string;
  text: string;
  html?: string;
};

/** A connection to the mail server. Made per message, so changed settings apply at once. */
export function mailServer(email: typeof env.email = env.email, limits: { connectionTimeout?: number; greetingTimeout?: number; socketTimeout?: number } = {}) {
  return nodemailer.createTransport({
    host: email.smtpHost,
    port: email.smtpPort,
    secure: email.smtpSecure,
    auth: email.smtpUser ? { user: email.smtpUser, pass: email.smtpPass } : undefined,
    ...limits,
  });
}

/**
 * Sends transactional mail through SMTP when SMTP_HOST is present. Otherwise
 * the message is logged — which is what makes the local magic-link flow
 * usable without an SMTP account.
 */
export async function sendEmail(message: OutboundEmail): Promise<{ delivered: boolean }> {
  if (!emailConfigured()) {
    console.info(
      [
        "",
        "──────────── EverGrace · local mail ────────────",
        `To:      ${message.to}`,
        `Subject: ${message.subject}`,
        "",
        message.text,
        "────────────────────────────────────────────────",
        "",
      ].join("\n"),
    );
    return { delivered: false };
  }

  await mailServer().sendMail({
    from: env.email.from,
    to: message.to,
    subject: message.subject,
    text: message.text,
    html: message.html,
    attachments: message.html?.includes(`cid:${LOGO_CID}`)
      ? [{ filename: "evergrace.png", content: LOGO_PNG_BASE64, encoding: "base64", cid: LOGO_CID, contentDisposition: "inline" }]
      : [],
  });

  return { delivered: true };
}

/** `joining`: they have just finished the check-in, and may have no account yet. */
export function magicLinkEmail(to: string, url: string, joining = false): OutboundEmail {
  return {
    to,
    subject: "Your EverGrace sign-in link",
    ...renderEmail({
      preview: "Use this secure link within 20 minutes. No password needed.",
      heading: joining ? "Welcome to EverGrace" : "Sign in to EverGrace",
      paragraphs: [
        joining
          ? "Thank you for completing your health check-in. Your recommended track is ready. Use the button below to confirm your email address and open your dashboard."
          : "We received a request to sign in with this email address. Use the button below to continue. There is no password to remember.",
      ],
      button: { label: joining ? "Open my dashboard" : "Sign in to EverGrace", url },
      details: [
        ["Expires", "20 minutes after it was sent"],
        ["Can be used", "once"],
      ],
      note: "If you didn’t ask for this, you can ignore this email. Nobody can sign in without the link, so please don’t forward it.",
    }),
  };
}

export function staffTokenEmail(
  to: string,
  url: string,
  purpose: "INVITE" | "RESET",
  hours: number,
  name?: string,
): OutboundEmail {
  const invite = purpose === "INVITE";
  return {
    to,
    subject: invite ? "You’re invited to the EverGrace staff console" : "Reset your EverGrace staff password",
    ...renderEmail({
      preview: invite
        ? "Choose a password to set up your staff account."
        : "Choose a new password for your staff account.",
      label: "Staff console",
      heading: invite ? "You’re invited to join the team" : "Reset your password",
      greeting: name ? `Hello ${name},` : undefined,
      paragraphs: [
        invite
          ? "You’ve been invited to help run EverGrace. Choose a password to set up your account and open the staff console."
          : "We received a request to reset the password for your staff account. Use the button below to choose a new one.",
      ],
      button: { label: invite ? "Set up my account" : "Choose a new password", url },
      details: [
        ["Expires", `${hours} hour${hours === 1 ? "" : "s"} after it was sent`],
        ["Can be used", "once"],
      ],
      note: invite
        ? "If you weren’t expecting this invitation, you can ignore this email."
        : "If you didn’t ask for this, you can ignore this email. Your password stays the same.",
    }),
  };
}
