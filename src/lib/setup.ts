import { emailGaps, muxGaps } from "./env";

/**
 * What to tell someone when a feature needs settings this site doesn't have.
 * Shown by `SetupDialog`. Only staff are told which settings: to a member the
 * names mean nothing, and they describe the server.
 */
export type SetupNotice = { title: string; message: string; settings?: string[] };

/** The payment service refused our settings, rather than the member's request. */
export class PaymentSetupError extends Error {}

export function paymentNotice(): SetupNotice {
  return {
    title: "Paid plans aren’t available yet",
    message:
      "Online payments haven’t been set up on this site. You haven’t been charged, and your plan hasn’t changed. Please try again later, or ask our staff for help.",
  };
}

export function emailNotice(): SetupNotice {
  return {
    title: "We can’t send email yet",
    message:
      "Email hasn’t been set up on this site, so no message was sent. Please ask our staff for help.",
  };
}

export function staffEmailNotice(message: string): SetupNotice {
  return { title: "Email isn’t set up", message, settings: emailGaps() };
}

const REFUSED: SetupNotice = {
  title: "We can’t send email right now",
  message:
    "This site’s email settings aren’t working, so no message was sent. Please ask our staff for help.",
};

/**
 * For a failed send: a notice when the settings are at fault (the server's name
 * is wrong, or it refused the password), null when trying again may work.
 */
export function emailFailureNotice(error: unknown): SetupNotice | null {
  const code = (error as { code?: string } | null)?.code ?? "";
  return ["EAUTH", "ENOAUTH", "EDNS", "ENOTFOUND"].includes(code) ? REFUSED : null;
}

export function videoNotice(): SetupNotice {
  return {
    title: "Video hosting isn’t fully set up",
    message:
      "Some of the Mux settings are missing, so an uploaded video would never become ready. Add the missing ones, or clear them all to keep videos on this server. Your file was not uploaded.",
    settings: muxGaps(),
  };
}
