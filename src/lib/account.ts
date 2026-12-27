import "server-only";

import { createHmac } from "node:crypto";
import { Prisma } from "@prisma/client";
import bcrypt from "bcryptjs";

import { audit } from "./audit";
import { currentSession, normalizeEmail, recentlyLeft, UNDO_DAYS, type Viewer } from "./auth";
import { createBillingProvider } from "./billing";
import { prisma } from "./db";
import { deviceName } from "./device";
import type { Role } from "./domain";
import { emailConfigured, env } from "./env";
import { addressInUseEmail, confirmEmailEmail, emailChangeNotice, passwordNotice, sendEmail } from "./mail";
import { isLimited, withinLimit } from "./rate-limit";
import { secretsMatch } from "./secrets";

const CONFIRM_HOURS = 24;
const FRESH_MINUTES = 15;

export const accountPath = (role: Role) => (role === "ADMIN" ? "/admin/account" : "/account");

// ---------------------------------------------------------------------------
// Proving it is really them, before a change that could lock the owner out
// ---------------------------------------------------------------------------

/** Opening an emailed link just now is as good as the password: it could reset it. */
async function cameByLinkJustNow(): Promise<boolean> {
  const session = await currentSession();
  return Boolean(session?.byLink && session.createdAt.getTime() > Date.now() - FRESH_MINUTES * 60_000);
}

/** Null when they may go on, otherwise what to tell them. */
export async function confirmIdentity(viewer: Viewer, password: string): Promise<string | null> {
  const { passwordHash } = await prisma.user.findUniqueOrThrow({ where: { id: viewer.id } });
  // A member without a password has nothing more to prove; the old address is told either way.
  if (!passwordHash && viewer.role === "MEMBER") return null;
  if (await cameByLinkJustNow()) return null;

  const attempts = `confirm-identity:${viewer.id}`;
  if (await isLimited(attempts, 5, 15 * 60)) return "Too many attempts. Please wait 15 minutes and try again.";
  if (passwordHash && (await bcrypt.compare(password, passwordHash))) return null;
  await withinLimit(attempts, 5, 15 * 60);
  return password ? "That isn’t your current password." : "Enter your current password.";
}

/** A notice that must not undo or hide what was already done. */
export async function tellQuietly(message: Parameters<typeof sendEmail>[0]): Promise<void> {
  if (!emailConfigured()) return;
  try {
    await sendEmail(message);
  } catch (error) {
    console.error("[account] security notice failed:", error);
  }
}

export const tellAboutPassword = (viewer: Viewer, change: "added" | "changed" | "removed") =>
  tellQuietly(passwordNotice(viewer.email, change, `${env.appUrl}${accountPath(viewer.role)}`));

// ---------------------------------------------------------------------------
// Changing the email address
//
// The new address must be confirmed by someone who is signed in to the account
// AND can read the new inbox. Either alone is not enough: a mistyped address
// would otherwise hand the account to whoever owns it.
//
// The old address hears about it, and can take the account back for a week.
// ---------------------------------------------------------------------------

/** Signed, so the links need no stored secret and the second notice can repeat the first one's. */
function tokenFor(purpose: "confirm" | "undo", id: string): string {
  const signature = createHmac("sha256", env.authSecret).update(`email-${purpose}:${id}`).digest("hex");
  return `${id}.${signature}`;
}

function idIn(purpose: "confirm" | "undo", token: string): string | null {
  const id = token.split(".")[0];
  return secretsMatch(token, tokenFor(purpose, id)) ? id : null;
}

const undoUrl = (id: string) => `${env.appUrl}/keep-email?token=${tokenFor("undo", id)}`;

async function isTaken(email: string, userId: string): Promise<boolean> {
  const [user, invite, left] = await Promise.all([
    prisma.user.count({ where: { email } }),
    // Accepting the invitation would turn this account into a staff one.
    prisma.staffToken.count({ where: { email, purpose: "INVITE", usedAt: null, expires: { gt: new Date() } } }),
    recentlyLeft(email, userId),
  ]);
  return user + invite > 0 || left;
}

/**
 * Sends the confirmation. Replaces any change still waiting. The answer is the
 * same for an address that is taken; only its owner is told.
 */
export async function startEmailChange(viewer: Viewer, rawEmail: string): Promise<{ delivered: boolean; devUrl?: string }> {
  const newEmail = normalizeEmail(rawEmail);
  const taken = await isTaken(newEmail, viewer.id);
  const expires = new Date(Date.now() + CONFIRM_HOURS * 3_600_000);
  // Sending again keeps the same change, so the notice already sent still works.
  const waiting = await prisma.emailChange.findFirst({ where: { userId: viewer.id, newEmail, confirmedAt: null } });
  const change = waiting
    ? await prisma.emailChange.update({ where: { id: waiting.id }, data: { expires } })
    : await prisma.$transaction(async (tx) => {
        await tx.emailChange.deleteMany({ where: { userId: viewer.id, confirmedAt: null } });
        return tx.emailChange.create({ data: { userId: viewer.id, oldEmail: viewer.email, newEmail, expires } });
      });
  const url = `${env.appUrl}${accountPath(viewer.role)}/email?token=${tokenFor("confirm", change.id)}`;
  let delivered: boolean;
  try {
    ({ delivered } = await sendEmail(
      taken ? addressInUseEmail(newEmail, `${env.appUrl}/login`) : confirmEmailEmail(newEmail, url, viewer.name),
    ));
  } catch (error) {
    if (!waiting) await prisma.emailChange.deleteMany({ where: { id: change.id } });
    throw error;
  }
  if (!waiting) {
    await tellQuietly(emailChangeNotice(viewer.email, newEmail, undoUrl(change.id), false));
    if (viewer.role === "ADMIN") await audit(viewer, "Asked to change their email", newEmail);
  }
  return { delivered, devUrl: delivered || taken || process.env.NODE_ENV === "production" ? undefined : url };
}

/** The change a confirmation link is for, if it still works for this person. */
export async function findEmailChange(viewer: Viewer, token: string) {
  const id = idIn("confirm", token);
  return id
    ? prisma.emailChange.findFirst({ where: { id, userId: viewer.id, confirmedAt: null, expires: { gt: new Date() } } })
    : null;
}

export async function finishEmailChange(viewer: Viewer, token: string): Promise<"done" | "expired" | "taken"> {
  const change = await findEmailChange(viewer, token);
  if (!change) return "expired";
  if (await isTaken(change.newEmail, viewer.id)) return "taken";

  try {
    const done = await prisma.$transaction(async (tx) => {
      // Conditional, so two clicks, or a click and a "wasn’t me", cannot both win.
      const { count } = await tx.emailChange.updateMany({
        where: { id: change.id, confirmedAt: null },
        data: { confirmedAt: new Date() },
      });
      if (count === 0) return false;
      await tx.user.update({ where: { id: viewer.id }, data: { email: change.newEmail } });
      // Links already sent to the old inbox must not open or reset anything.
      await tx.magicLinkToken.deleteMany({ where: { email: change.oldEmail } });
      await tx.staffToken.deleteMany({ where: { email: change.oldEmail } });
      return true;
    });
    if (!done) return "expired";
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return "taken";
    throw error;
  }

  if (viewer.role === "ADMIN") await audit({ email: change.oldEmail }, "Changed their email", change.newEmail);
  await tellQuietly(emailChangeNotice(change.oldEmail, change.newEmail, undoUrl(change.id), true));
  await syncBillingEmail(viewer.id);
  return "done";
}

/** The change an undo link is for, while it can still be undone. */
export async function findUndo(token: string) {
  const id = idIn("undo", token);
  if (!id) return null;
  const change = await prisma.emailChange.findUnique({ where: { id }, include: { user: { select: { role: true } } } });
  const until = change && (change.confirmedAt ?? change.createdAt).getTime() + UNDO_DAYS * 86_400_000;
  return until && until > Date.now() ? change : null;
}

/**
 * "This wasn’t me": the old address keeps the account. Whoever asked was signed
 * in and may know the password, so both stop working.
 */
export async function undoEmailChange(token: string): Promise<{ ok: true; role: Role } | { ok: false }> {
  const change = await findUndo(token);
  if (!change) return { ok: false };
  const { userId, oldEmail, createdAt } = change;
  await prisma.$transaction([
    // Later changes too: they were made by the same visitor.
    prisma.emailChange.deleteMany({ where: { userId, OR: [{ createdAt: { gte: createdAt } }, { confirmedAt: null }] } }),
    prisma.session.deleteMany({ where: { userId } }),
    prisma.user.update({
      where: { id: userId },
      data: { email: change.confirmedAt ? oldEmail : undefined, passwordHash: null, passwordChangedAt: null },
    }),
    prisma.magicLinkToken.deleteMany({ where: { email: change.newEmail } }),
    prisma.staffToken.deleteMany({ where: { email: change.newEmail, purpose: "RESET" } }),
  ]);
  const role = change.user.role as Role;
  if (role === "ADMIN") await audit({ email: oldEmail }, "Stopped an email change", change.newEmail);
  if (change.confirmedAt) await syncBillingEmail(userId);
  return { ok: true, role };
}

/** Receipts follow the address. The change stands even if Stripe can’t be told. */
async function syncBillingEmail(userId: string): Promise<void> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user?.stripeCustomerId) return;
  try {
    await createBillingProvider().updateEmail(user.stripeCustomerId, user.email);
  } catch (error) {
    console.error("[account] Stripe was not told about a new address:", error);
  }
}

// ---------------------------------------------------------------------------
// What the account page shows
// ---------------------------------------------------------------------------

export async function getSecurity(viewer: Viewer) {
  const now = new Date();
  const [user, pending, sessions, current, fresh] = await Promise.all([
    prisma.user.findUniqueOrThrow({
      where: { id: viewer.id },
      select: { passwordHash: true, passwordChangedAt: true },
    }),
    prisma.emailChange.findFirst({ where: { userId: viewer.id, confirmedAt: null, expires: { gt: now } } }),
    prisma.session.findMany({ where: { userId: viewer.id, expires: { gt: now } }, orderBy: { createdAt: "desc" }, take: 20 }),
    currentSession(),
    cameByLinkJustNow(),
  ]);
  const hasPassword = user.passwordHash !== null;
  const date = (value: Date) => value.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
  return {
    email: viewer.email,
    role: viewer.role,
    hasPassword,
    passwordChanged: user.passwordChangedAt ? date(user.passwordChangedAt) : null,
    /** Whether changes ask for the current password. */
    asksPassword: !fresh && (hasPassword || viewer.role === "ADMIN"),
    pendingEmail: pending?.newEmail ?? null,
    devices: sessions
      .map((session) => ({
        id: session.id,
        name: deviceName(session.userAgent),
        since: date(session.createdAt),
        current: session.id === current?.id,
      }))
      .sort((a, b) => Number(b.current) - Number(a.current)),
  };
}
export type Security = Awaited<ReturnType<typeof getSecurity>>;
