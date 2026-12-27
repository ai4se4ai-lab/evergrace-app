"use server";

import { cookies } from "next/headers";

import { getViewer, issueMagicLink, normalizeEmail, saveCheckIn } from "@/lib/auth";
import { computeTrack, type Track } from "@/lib/domain";
import { clientIp, withinLimit } from "@/lib/rate-limit";
import { emailFailureNotice, emailNotice, type SetupNotice } from "@/lib/setup";
import { healthCheckInSchema, signUpSchema } from "@/lib/validation";

const PENDING_CHECKIN_COOKIE = "evergrace_pending_checkin";

export type CheckInResult = {
  ok: boolean;
  track?: Track;
  message?: string;
  fieldErrors?: Record<string, string>;
};

/**
 * Step 1 of onboarding (spec §6.2): the answers are scored **server-side** —
 * the client never decides a member's track — and stashed in a short-lived
 * cookie so they survive the account-creation round trip.
 */
export async function submitHealthCheckIn(input: unknown): Promise<CheckInResult> {
  const parsed = healthCheckInSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: "Please answer every question." };
  }

  const track = computeTrack(parsed.data);
  const viewer = await getViewer();

  if (viewer) {
    await saveCheckIn(viewer.id, parsed.data);
    return { ok: true, track };
  }

  const store = await cookies();
  store.set(PENDING_CHECKIN_COOKIE, JSON.stringify(parsed.data), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 2,
  });
  return { ok: true, track };
}

/**
 * Step 2: send the sign-in link from the result screen. The name, age and
 * answers travel with the link and are saved when it is opened, so nobody can
 * write to an account by typing its address here (AUT-1).
 */
export async function createAccountFromCheckIn(
  _prev: unknown,
  formData: FormData,
): Promise<CheckInResult & { devUrl?: string; setup?: SetupNotice }> {
  const parsed = signUpSchema.safeParse({
    email: formData.get("email"),
    name: formData.get("name") || undefined,
    age: formData.get("age") || undefined,
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      fieldErrors[String(issue.path[0])] = issue.message;
    }
    return { ok: false, fieldErrors };
  }

  const store = await cookies();
  const pendingRaw = store.get(PENDING_CHECKIN_COOKIE)?.value;
  if (!pendingRaw) {
    return { ok: false, message: "Your answers expired. Please run the check-in again." };
  }

  const pending = healthCheckInSchema.safeParse(parseJson(pendingRaw));
  if (!pending.success) {
    return { ok: false, message: "Your answers expired. Please run the check-in again." };
  }

  const track = computeTrack(pending.data);
  const email = normalizeEmail(parsed.data.email);

  const limited =
    !(await withinLimit(`link:${email}`, 6, 900)) ||
    !(await withinLimit(`link-ip:${await clientIp()}`, 60, 900));
  if (limited) {
    return { ok: false, message: "Too many attempts. Please wait 15 minutes and try again." };
  }

  let link;
  try {
    link = await issueMagicLink(email, {
      redirectTo: "/dashboard",
      pending: { name: parsed.data.name, age: parsed.data.age, answers: pending.data },
    });
  } catch (error) {
    console.error("[onboarding] sign-in email failed:", error);
    const setup = emailFailureNotice(error);
    return setup
      ? { ok: false, message: `${setup.title}.`, setup }
      : { ok: false, message: "We couldn’t send the email just now. Please try again in a minute." };
  }
  // The answers are kept when nothing was sent, so they can try again.
  if (!link.delivered && !link.devUrl) {
    return {
      ok: false,
      message: "No email was sent, because email isn’t set up on this site yet.",
      setup: emailNotice(),
    };
  }
  store.delete(PENDING_CHECKIN_COOKIE);
  return {
    ok: true,
    track,
    devUrl: link.devUrl,
    message: link.delivered
      ? `Open the link we sent to ${email} to finish. It expires in 20 minutes.`
      : "Local mode: no email was sent. Use the link below to open your dashboard.",
    setup: link.delivered ? undefined : emailNotice(),
  };
}

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
