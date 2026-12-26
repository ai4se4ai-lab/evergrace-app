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
} from "@/lib/auth";
import { prisma } from "@/lib/db";
import { clientIp, isLimited, withinLimit } from "@/lib/rate-limit";
import { safePath } from "@/lib/urls";
import { adminLoginSchema, emailSchema, passwordSchema } from "@/lib/validation";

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
    return { ok: false, message: "We couldn’t send the email just now. Please try again in a minute." };
  }
  return {
    ok: true,
    message: linkMessage(result, `We’ve sent a sign-in link to ${parsed.data}. It expires in 20 minutes.`),
    devUrl: result.devUrl,
  };
}

/** Says what really happened to the message, including when nothing was sent. */
function linkMessage(result: { delivered: boolean; devUrl?: string }, sent: string): string {
  if (result.delivered) return sent;
  return result.devUrl
    ? "Local mode: no email was sent. Use the link below."
    : "Email isn’t set up on this site yet, so the link was written to the server log. Please ask staff for help.";
}

export async function adminSignIn(
  _prev: FormState | null,
  formData: FormData,
): Promise<FormState> {
  const parsed = adminLoginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      fieldErrors[String(issue.path[0])] = issue.message;
    }
    return { ok: false, fieldErrors };
  }

  // Only failures count, and per address and network together, so guessing is
  // slowed without letting a stranger lock a colleague out.
  const attempts = `admin:${normalizeEmail(parsed.data.email)}:${await clientIp()}`;
  if (await isLimited(attempts, 10, QUARTER_HOUR)) return { ok: false, message: TOO_MANY };

  const result = await verifyAdminCredentials(parsed.data.email, parsed.data.password);
  if (!result.ok) {
    await withinLimit(attempts, 10, QUARTER_HOUR);
    // One message for both wrong-email and wrong-password.
    return { ok: false, message: "Those credentials don’t match a staff account." };
  }

  await createSession(result.userId);
  const next = safePath(String(formData.get("next") ?? ""));
  redirect(next?.startsWith("/admin/") ? next : "/admin/reports");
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
  return {
    ok: true,
    message: "If that address belongs to a staff account, a reset link is on its way. It expires in 1 hour.",
    devUrl: result?.devUrl,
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
  redirect("/admin/reports");
}

export async function signOut(): Promise<void> {
  await destroySession();
  redirect("/");
}
