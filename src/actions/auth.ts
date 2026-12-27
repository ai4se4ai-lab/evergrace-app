"use server";

import { redirect } from "next/navigation";

import {
  createSession,
  destroySession,
  issueMagicLink,
  issueStaffToken,
  normalizeEmail,
  redeemStaffToken,
  verifyAdminCredentials,
  verifyCredentials,
} from "@/lib/auth";
import { prisma } from "@/lib/db";
import { emailConfigured } from "@/lib/env";
import { clientIp, isLimited, withinLimit } from "@/lib/rate-limit";
import { emailFailureNotice, emailNotice, type SetupNotice } from "@/lib/setup";
import { safePath } from "@/lib/urls";
import { emailSchema, passwordSchema, signInSchema } from "@/lib/validation";

const QUARTER_HOUR = 15 * 60;
const TOO_MANY = "Too many attempts. Please wait 15 minutes and try again.";

/** Per address, so nobody's inbox is flooded; per network, so one host can't try many. */
async function mayEmail(email: string): Promise<boolean> {
  const ip = await clientIp();
  const [byEmail, byIp] = [
    await withinLimit(`link:${normalizeEmail(email)}`, 6, QUARTER_HOUR),
    await withinLimit(`link-ip:${ip}`, 60, QUARTER_HOUR),
  ];
  return byEmail && byIp;
}

export type FormState = {
  ok: boolean;
  message?: string;
  /** Local-mode magic link, so sign-in works without a mailbox. */
  devUrl?: string;
  /** Email isn’t set up; shown in a dialog. */
  setup?: SetupNotice;
  fieldErrors?: Record<string, string>;
};

export async function requestMagicLink(
  _prev: FormState | null,
  formData: FormData,
): Promise<FormState> {
  const parsed = emailSchema.safeParse(formData.get("email"));
  if (!parsed.success) {
    return { ok: false, fieldErrors: { email: parsed.error.issues[0].message } };
  }

  if (!(await mayEmail(parsed.data))) return { ok: false, message: TOO_MANY };

  const next = formData.get("next");
  let result;
  try {
    result = await issueMagicLink(parsed.data, {
      redirectTo: typeof next === "string" ? next : null,
    });
  } catch (error) {
    console.error("[auth] sign-in email failed:", error);
    const setup = emailFailureNotice(error);
    return setup
      ? { ok: false, message: setup.title + ".", setup }
      : { ok: false, message: "We couldn’t send the email just now. Please try again in a minute." };
  }
  if (!result.delivered) return notSent(result.devUrl);
  return {
    ok: true,
    message: `We’ve sent a sign-in link to ${parsed.data}. It expires in 20 minutes.`,
  };
}

/** Never says a message is on its way when none was sent. */
function notSent(devUrl?: string): FormState {
  return devUrl
    ? { ok: true, message: "Local mode: no email was sent. Use the link below.", devUrl, setup: emailNotice() }
    : { ok: false, message: "No email was sent, because email isn’t set up on this site yet.", setup: emailNotice() };
}

export async function adminSignIn(_prev: FormState | null, formData: FormData): Promise<FormState> {
  const result = await checkPassword(formData, verifyAdminCredentials, "Those credentials don’t match a staff account.");
  if (!result.ok) return result.state;

  await createSession(result.userId);
  const next = safePath(String(formData.get("next") ?? ""));
  redirect(next?.startsWith("/admin/") ? next : "/admin");
}

/** For members who have added a password. Staff may use it too. */
export async function passwordSignIn(_prev: FormState | null, formData: FormData): Promise<FormState> {
  const result = await checkPassword(
    formData,
    verifyCredentials,
    "That doesn’t match an account with a password. You can always sign in with an email link instead.",
  );
  if (!result.ok) return result.state;

  await createSession(result.userId);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: result.userId } });
  const home = user.role === "ADMIN" ? "/admin" : user.track ? "/dashboard" : "/onboarding";
  redirect(safePath(String(formData.get("next") ?? "")) ?? home);
}

async function checkPassword(
  formData: FormData,
  verify: (login: string, password: string) => Promise<{ ok: true; userId: string } | { ok: false }>,
  refusal: string,
): Promise<{ ok: true; userId: string } | { ok: false; state: FormState }> {
  const parsed = signInSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      fieldErrors[String(issue.path[0])] = issue.message;
    }
    return { ok: false, state: { ok: false, fieldErrors } };
  }

  // Only failures count, and per address and network together, so guessing is
  // slowed without letting a stranger lock a colleague out.
  const attempts = `password:${normalizeEmail(parsed.data.email)}:${await clientIp()}`;
  if (await isLimited(attempts, 10, QUARTER_HOUR)) return { ok: false, state: { ok: false, message: TOO_MANY } };

  const result = await verify(parsed.data.email, parsed.data.password);
  if (!result.ok) {
    await withinLimit(attempts, 10, QUARTER_HOUR);
    // One message for both an unknown account and a wrong password.
    return { ok: false, state: { ok: false, message: refusal } };
  }
  return result;
}

/** The answer is the same whether or not the address belongs to staff. */
export async function requestPasswordReset(
  _prev: FormState | null,
  formData: FormData,
): Promise<FormState> {
  const parsed = emailSchema.safeParse(formData.get("email"));
  if (!parsed.success) {
    return { ok: false, fieldErrors: { email: parsed.error.issues[0].message } };
  }
  if (!(await mayEmail(parsed.data))) return { ok: false, message: TOO_MANY };

  const staff = await prisma.user.findFirst({
    where: { email: normalizeEmail(parsed.data), role: "ADMIN" },
  });
  // A sending failure is logged, not shown: it would reveal that the account exists.
  const result = staff
    ? await issueStaffToken("RESET", staff.email).catch((error) => {
        console.error("[auth] reset email failed:", error);
        return null;
      })
    : null;
  // Said for every address, so it reveals nothing about this one.
  if (!emailConfigured()) {
    const production = process.env.NODE_ENV === "production";
    return {
      ok: !production,
      message: "No email was sent, because email isn’t set up on this site yet.",
      devUrl: result?.devUrl,
      setup: emailNotice(),
    };
  }
  return {
    ok: true,
    message: "If that address belongs to a staff account, a reset link is on its way. It expires in 1 hour.",
  };
}

export async function setStaffPassword(
  _prev: FormState | null,
  formData: FormData,
): Promise<FormState> {
  const parsed = passwordSchema.safeParse(formData.get("password"));
  if (!parsed.success) {
    return { ok: false, fieldErrors: { password: parsed.error.issues[0].message } };
  }
  if (formData.get("confirm") !== parsed.data) {
    return { ok: false, fieldErrors: { confirm: "The two passwords don’t match." } };
  }
  const done = await redeemStaffToken(String(formData.get("token") ?? ""), parsed.data);
  if (!done) return { ok: false, message: "That link has expired or was already used. Ask for a new one." };
  redirect("/admin");
}

export async function signOut(): Promise<void> {
  await destroySession();
  redirect("/");
}
