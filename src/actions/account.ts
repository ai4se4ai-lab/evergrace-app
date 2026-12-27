"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  accountPath,
  confirmIdentity,
  finishEmailChange,
  startEmailChange,
  tellAboutPassword,
  undoEmailChange,
} from "@/lib/account";
import { audit } from "@/lib/audit";
import { currentSession, hashPassword, normalizeEmail, requireViewer } from "@/lib/auth";
import { avatarKey } from "@/lib/avatars";
import { prisma } from "@/lib/db";
import { emailConfigured } from "@/lib/env";
import { removeMedia } from "@/lib/media/storage";
import { withinLimit } from "@/lib/rate-limit";
import { emailFailureNotice, emailNotice } from "@/lib/setup";
import { avatarSchema, emailSchema, passwordSchema } from "@/lib/validation";

import type { ActionResult } from "./member";

/** Email, password, picture and devices, for members and staff alike. */
export type AccountResult = ActionResult & {
  /** Outside production, so the change can be tried without a mailbox. */
  devUrl?: string;
};

const TOO_MANY = "Too many attempts. Please wait an hour and try again.";
const text = (value: unknown) => (typeof value === "string" ? value : "");
const refresh = () => revalidatePath("/", "layout");

export async function changeEmail(input: { email?: unknown; password?: unknown }): Promise<AccountResult> {
  const viewer = await requireViewer();
  const parsed = emailSchema.max(254).safeParse(input.email);
  if (!parsed.success) return { ok: false, field: "email", message: parsed.error.issues[0].message };
  const email = normalizeEmail(parsed.data);
  if (email === viewer.email) return { ok: false, field: "email", message: "That is already your address." };

  const refusal = await confirmIdentity(viewer, text(input.password));
  if (refusal) return { ok: false, field: "password", message: refusal };
  return sendConfirmation(viewer, email);
}

/** Asks nothing again: the address was already allowed when it was entered. */
export async function resendEmailChange(): Promise<AccountResult> {
  const viewer = await requireViewer();
  const pending = await prisma.emailChange.findFirst({ where: { userId: viewer.id, confirmedAt: null } });
  if (!pending) return { ok: false, message: "There is no address waiting to be confirmed." };
  return sendConfirmation(viewer, pending.newEmail);
}

async function sendConfirmation(viewer: Awaited<ReturnType<typeof requireViewer>>, email: string): Promise<AccountResult> {
  if (!emailConfigured() && process.env.NODE_ENV === "production") {
    return { ok: false, message: "Your address can’t be changed until email works on this site.", setup: emailNotice() };
  }
  // Per person and per inbox, so nobody can be flooded.
  const allowed = [
    await withinLimit(`email-change:${viewer.id}`, 6, 3600),
    await withinLimit(`link:${email}`, 6, 15 * 60),
  ];
  if (allowed.includes(false)) return { ok: false, message: TOO_MANY };

  try {
    const { delivered, devUrl } = await startEmailChange(viewer, email);
    refresh();
    return {
      ok: true,
      message: delivered ? `We’ve sent a link to ${email}.` : "Local mode: no email was sent. Use the link below.",
      devUrl,
    };
  } catch (error) {
    console.error("[account] confirmation email failed:", error);
    const setup = emailFailureNotice(error) ?? undefined;
    return { ok: false, setup, message: "We couldn’t send the email just now. Your address hasn’t changed." };
  }
}

export async function cancelEmailChange(): Promise<AccountResult> {
  const viewer = await requireViewer();
  await prisma.emailChange.deleteMany({ where: { userId: viewer.id, confirmedAt: null } });
  refresh();
  return { ok: true, message: `Cancelled. Your address is still ${viewer.email}.` };
}

/** The button on the page the emailed link opens. */
export async function confirmEmail(token: string): Promise<AccountResult> {
  const viewer = await requireViewer();
  const result = await finishEmailChange(viewer, text(token));
  if (result === "done") {
    refresh();
    redirect(`${accountPath(viewer.role)}?email=changed`);
  }
  return {
    ok: false,
    message:
      result === "taken"
        ? "That address can’t be used for this account. Please choose another."
        : "This link has expired or was already used.",
  };
}

/** "This wasn’t me". Works signed out, because it is opened from the old inbox. */
export async function keepEmail(token: string): Promise<AccountResult> {
  const result = await undoEmailChange(text(token));
  if (!result.ok) return { ok: false, message: "This link has expired or was already used." };
  refresh();
  redirect(`/keep-email?done=${result.role === "ADMIN" ? "staff" : "member"}`);
}

export async function changePassword(input: { current?: unknown; password?: unknown; confirm?: unknown }): Promise<AccountResult> {
  const viewer = await requireViewer();
  const parsed = passwordSchema.safeParse(input.password);
  if (!parsed.success) return { ok: false, field: "password", message: parsed.error.issues[0].message };
  if (input.confirm !== parsed.data) return { ok: false, field: "confirm", message: "The two passwords don’t match." };

  const refusal = await confirmIdentity(viewer, text(input.current));
  if (refusal) return { ok: false, field: "current", message: refusal };

  const passwordHash = await hashPassword(parsed.data);
  const session = await currentSession();
  const [before] = await prisma.$transaction([
    prisma.user.findUniqueOrThrow({ where: { id: viewer.id }, select: { passwordHash: true } }),
    prisma.user.update({ where: { id: viewer.id }, data: { passwordHash, passwordChangedAt: new Date() } }),
    // Whoever knew the old one is signed out, and a reset link already sent stops working.
    prisma.session.deleteMany({ where: { userId: viewer.id, id: { not: session?.id } } }),
    prisma.staffToken.deleteMany({ where: { email: viewer.email, purpose: "RESET" } }),
  ]);
  if (viewer.role === "ADMIN") await audit(viewer, "Changed their password", viewer.email);
  await tellAboutPassword(viewer, before.passwordHash ? "changed" : "added");
  refresh();
  return { ok: true, message: "Your password is saved. Your other devices are signed out." };
}

/** Members only: staff sign in with a password. */
export async function removePassword(input: { current?: unknown }): Promise<AccountResult> {
  const viewer = await requireViewer();
  if (viewer.role !== "MEMBER") return { ok: false, message: "Staff accounts need a password." };
  const refusal = await confirmIdentity(viewer, text(input.current));
  if (refusal) return { ok: false, field: "current", message: refusal };
  await prisma.user.update({ where: { id: viewer.id }, data: { passwordHash: null, passwordChangedAt: null } });
  await tellAboutPassword(viewer, "removed");
  refresh();
  return { ok: true, message: "Your password is removed. You sign in with an email link." };
}

/** One of the drawings, or null for initials. Photos arrive through the upload route. */
export async function chooseAvatar(path: string | null): Promise<AccountResult> {
  const viewer = await requireViewer();
  const parsed = avatarSchema.nullable().safeParse(path);
  if (!parsed.success) return { ok: false, message: "Choose one of the pictures." };
  await prisma.user.update({ where: { id: viewer.id }, data: { avatar: parsed.data } });
  await removeMedia("avatars", avatarKey(viewer.avatar));
  refresh();
  return { ok: true, message: parsed.data ? "Your picture is saved." : "Your picture is removed." };
}

/** Signs out one other device, or all of them. */
export async function endSessions(id?: string): Promise<AccountResult> {
  const viewer = await requireViewer();
  const session = await currentSession();
  const { count } = await prisma.session.deleteMany({
    where: { userId: viewer.id, id: { not: session?.id, ...(id === undefined ? {} : { equals: text(id) }) } },
  });
  refresh();
  return { ok: true, message: count === 1 ? "That device is signed out." : `${count} devices are signed out.` };
}
