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

/** To the new address. Nothing changes until this link is opened by the signed-in owner. */
export function confirmEmailEmail(to: string, url: string, name: string | null): OutboundEmail {
  return {
    to,
    subject: "Confirm your new EverGrace email address",
    ...renderEmail({
      preview: "One more step, and this becomes the address you sign in with.",
      heading: "Confirm your new address",
      greeting: name ? `Hello ${name},` : undefined,
      paragraphs: [
        "You asked to use this address for your EverGrace account. Use the button below on a device where you are signed in, then press Confirm.",
        "Until then, your old address stays in use.",
      ],
      button: { label: "Confirm this address", url },
      details: [
        ["New address", to],
        ["Expires", "24 hours after it was sent"],
      ],
      note: "If you didn’t ask for this, you can ignore this email. Nothing will change.",
    }),
  };
}

/** To an address that already has an account, so the person asking is not told so. */
export function addressInUseEmail(to: string, url: string): OutboundEmail {
  return {
    to,
    subject: "This address already has an EverGrace account",
    ...renderEmail({
      preview: "Someone tried to use your address for another account.",
      heading: "You already have an account",
      paragraphs: [
        "Someone asked to use this address for a different EverGrace account. It is already in use, so nothing was changed.",
        "If that was you, sign in with this address instead, or choose another one.",
      ],
      button: { label: "Sign in", url },
      note: "If it wasn’t you, there is nothing you need to do.",
    }),
  };
}

/** To the old address: when a change is asked for, and again when it is made. */
export function emailChangeNotice(to: string, newEmail: string, undoUrl: string, done: boolean): OutboundEmail {
  return {
    to,
    subject: done ? "Your EverGrace email address was changed" : "Someone asked to change your EverGrace email address",
    ...renderEmail({
      preview: done ? "Not you? You can still undo this." : "Not you? You can stop this.",
      label: "Account security",
      heading: done ? "Your email address was changed" : "A change to your email address",
      paragraphs: [
        done
          ? "Your EverGrace account now uses a different email address. Sign-in links and news go there from now on."
          : "We were asked to move your EverGrace account to a different email address. It will change once that address is confirmed.",
        "If this was you, there is nothing to do. If it wasn’t, use the button below: it keeps this address and signs out every device.",
      ],
      button: { label: "This wasn’t me", url: undoUrl },
      details: [
        ["New address", newEmail],
        ["You can undo it for", "7 days"],
      ],
    }),
  };
}

export function passwordNotice(to: string, change: "added" | "changed" | "removed", url: string): OutboundEmail {
  return {
    to,
    subject: `Your EverGrace password was ${change}`,
    ...renderEmail({
      preview: "If this was you, there is nothing to do.",
      label: "Account security",
      heading: `Your password was ${change}`,
      paragraphs: [
        change === "removed"
          ? "Your account no longer has a password. You sign in with an emailed link."
          : "The password of your EverGrace account was just saved. Your other devices were signed out.",
        "If this was you, there is nothing to do. If it wasn’t, open your account and choose a new password straight away.",
      ],
      button: { label: "Open my account", url },
    }),
  };
}
