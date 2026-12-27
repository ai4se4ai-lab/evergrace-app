import "server-only";

import { createHash, randomBytes } from "node:crypto";
import type { User } from "@prisma/client";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";

import { prisma } from "./db";
import { computeTrack, type HealthAnswers, type Plan, type Role, type Track } from "./domain";
import { env } from "./env";
import { magicLinkEmail, sendEmail, staffTokenEmail } from "./mail";
import { SESSION_COOKIE } from "./session-cookie";
import { safePath } from "./urls";

export { SESSION_COOKIE };

const SESSION_DAYS = 30;
const MAGIC_LINK_MINUTES = 20;

export type Viewer = {
  id: string;
  email: string;
  name: string | null;
  role: Role;
  plan: Plan;
  track: Track | null;
  age: number | null;
  createdAt: Date;
  timezone: string;
  intensityClearedAt: Date | null;
};

function toViewer(user: User): Viewer {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role as Role,
    plan: user.plan as Plan,
    track: user.track as Track | null,
    age: user.age,
    createdAt: user.createdAt,
    timezone: user.timezone,
    intensityClearedAt: user.intensityClearedAt,
  };
}

// ---------------------------------------------------------------------------
// Session tokens
//
// The token is opaque random bytes; only its SHA-256 hash is stored, so a
// database leak does not hand out live sessions. Sessions are DB-backed (not
// JWTs) so a plan change or role change takes effect on the next request —
// spec §6.3.
// ---------------------------------------------------------------------------

function hashToken(token: string): string {
  return createHash("sha256").update(`${token}${env.authSecret}`).digest("hex");
}

/** Reads the viewer for the current request, or null when signed out. */
export async function getViewer(): Promise<Viewer | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const session = await prisma.session.findUnique({
    where: { sessionToken: hashToken(token) },
    include: { user: true },
  });
  if (!session || session.expires < new Date()) return null;

  // Suspending deletes sessions too; this covers one created at the same moment.
  if (session.user.suspendedAt) return null;
  return toViewer(session.user);
}

/** Throws when there is no signed-in member. Use inside member-only actions. */
export async function requireViewer(): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) throw new AuthError("You need to be signed in to do that.");
  return viewer;
}

/**
 * Throws unless the caller is an admin. Every admin Server Action calls this —
 * middleware alone is never trusted (spec §5).
 */
export async function requireAdmin(): Promise<Viewer> {
  const viewer = await requireViewer();
  if (viewer.role !== "ADMIN") throw new AuthError("Administrator access required.");
  return viewer;
}

/**
 * First line of every page under /admin; sends anyone else away. The layout's
 * check is not enough: Next.js leaves layouts out when moving between pages, and
 * whoever makes the request decides whether it is asked to.
 */
export async function requireStaffPage(): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) redirect("/admin/login");
  if (viewer.role !== "ADMIN") redirect("/dashboard");
  return viewer;
}

export class AuthError extends Error {}

export async function createSession(userId: string): Promise<void> {
  const token = randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000);

  await prisma.session.create({
    data: { sessionToken: hashToken(token), userId, expires },
  });
  await prisma.user.update({ where: { id: userId }, data: { lastActiveAt: new Date() } });

  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    // Follows the address the site is served from, so plain-http installs on a
    // local network can still sign in.
    secure: env.appUrl.startsWith("https://"),
    path: "/",
    expires,
  });
}

export async function destroySession(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) {
    await prisma.session.deleteMany({ where: { sessionToken: hashToken(token) } });
  }
  store.delete(SESSION_COOKIE);
}

/** Keeps the derived member-status clock honest without a write on every hit. */
export async function touchLastActive(userId: string): Promise<void> {
  await prisma.user.update({ where: { id: userId }, data: { lastActiveAt: new Date() } });
}

// ---------------------------------------------------------------------------
// Member sign-in: passwordless magic link
// ---------------------------------------------------------------------------

export type MagicLinkResult = {
  /** True when a real email went out. False in local mode. */
  delivered: boolean;
  /** Only returned outside production, so local sign-in needs no mailbox. */
  devUrl?: string;
};

/** Sign-up details held until the address proves to be theirs (AUT-1). */
export type PendingProfile = { name?: string; age?: number; answers: HealthAnswers };

export async function issueMagicLink(
  rawEmail: string,
  options: { redirectTo?: string | null; pending?: PendingProfile } = {},
): Promise<MagicLinkResult> {
  const email = normalizeEmail(rawEmail);
  const token = randomBytes(32).toString("hex");

  await prisma.magicLinkToken.create({
    data: {
      tokenHash: hashToken(token),
      email,
      expires: new Date(Date.now() + MAGIC_LINK_MINUTES * 60_000),
      redirectTo: safePath(options.redirectTo),
      pending: options.pending,
    },
  });

  const url = `${env.appUrl}/api/auth/callback?token=${token}`;
  const { delivered } = await sendEmail(magicLinkEmail(email, url, Boolean(options.pending)));
  return {
    delivered,
    devUrl: delivered || process.env.NODE_ENV === "production" ? undefined : url,
  };
}

/**
 * Spends a sign-in link and signs the member in, creating the account on first
 * use. Returns null when it is unknown, expired, already used, or the account is
 * suspended.
 */
export async function consumeMagicLink(
  token: string,
): Promise<{ viewer: Viewer; redirectTo: string | null } | null> {
  const tokenHash = hashToken(token);
  const now = new Date();

  // One conditional update, so of two simultaneous clicks only one succeeds.
  const { count } = await prisma.magicLinkToken.updateMany({
    where: { tokenHash, usedAt: null, expires: { gt: now } },
    data: { usedAt: now },
  });
  if (count === 0) return null;
  const record = await prisma.magicLinkToken.findUniqueOrThrow({ where: { tokenHash } });

  const user = await prisma.user.upsert({
    where: { email: record.email },
    update: { lastActiveAt: now },
    create: { email: record.email, role: "MEMBER", plan: "BASIC" },
  });
  if (user.suspendedAt) return null;

  const pending = record.pending as PendingProfile | null;
  if (pending) {
    await prisma.user.update({
      where: { id: user.id },
      data: { name: pending.name, age: pending.age },
    });
    await saveCheckIn(user.id, pending.answers);
  }

  await createSession(user.id);
  const fresh = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
  return { viewer: toViewer(fresh), redirectTo: record.redirectTo };
}

/** Stores the answers and the track they lead to. New answers void old clearance. */
export async function saveCheckIn(userId: string, answers: HealthAnswers): Promise<Track> {
  const track = computeTrack(answers);
  const data = { ...answers, computedTrack: track, answeredAt: new Date() };
  await prisma.$transaction([
    prisma.healthCheckIn.upsert({
      where: { userId },
      update: data,
      create: { userId, ...data },
    }),
    prisma.user.update({ where: { id: userId }, data: { track, intensityClearedAt: null } }),
  ]);
  return track;
}

// ---------------------------------------------------------------------------
// Admin sign-in: email + password
// ---------------------------------------------------------------------------

export async function verifyAdminCredentials(
  rawEmail: string,
  password: string,
): Promise<{ ok: true; userId: string } | { ok: false }> {
  const email = normalizeEmail(rawEmail);
  const user = await prisma.user.findUnique({ where: { email } });

  // Compare against a dummy hash when the account is missing or member-only so
  // the response time does not reveal which emails are admin accounts.
  const hash = user?.role === "ADMIN" && user.passwordHash ? user.passwordHash : DUMMY_HASH;
  const matches = await bcrypt.compare(password, hash);

  if (!user || user.role !== "ADMIN" || !user.passwordHash || !matches) return { ok: false };
  return { ok: true, userId: user.id };
}

const DUMMY_HASH = bcrypt.hashSync("no account has this password", 10);

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

// ---------------------------------------------------------------------------
// Staff invitations and password resets (AUT-4)
// ---------------------------------------------------------------------------

const STAFF_TOKEN_HOURS = { INVITE: 72, RESET: 1 } as const;

export async function issueStaffToken(
  purpose: keyof typeof STAFF_TOKEN_HOURS,
  rawEmail: string,
  name?: string,
): Promise<MagicLinkResult> {
  const email = normalizeEmail(rawEmail);
  const token = randomBytes(32).toString("hex");
  const hours = STAFF_TOKEN_HOURS[purpose];

  // Only the newest link works.
  await prisma.staffToken.deleteMany({ where: { email, usedAt: null } });
  await prisma.staffToken.create({
    data: {
      tokenHash: hashToken(token),
      email,
      name,
      purpose,
      expires: new Date(Date.now() + hours * 3_600_000),
    },
  });

  const url = `${env.appUrl}/admin/set-password?token=${token}`;
  const { delivered } = await sendEmail(staffTokenEmail(email, url, purpose, hours, name));
  return {
    delivered,
    devUrl: delivered || process.env.NODE_ENV === "production" ? undefined : url,
  };
}

export async function findStaffToken(token: string) {
  return prisma.staffToken.findFirst({
    where: { tokenHash: hashToken(token), usedAt: null, expires: { gt: new Date() } },
  });
}

/** Sets the password and signs in. Other sessions end, in case one was stolen. */
export async function redeemStaffToken(token: string, password: string): Promise<boolean> {
  const passwordHash = await hashPassword(password);
  const userId = await prisma.$transaction(async (tx) => {
    const { count } = await tx.staffToken.updateMany({
      where: { tokenHash: hashToken(token), usedAt: null, expires: { gt: new Date() } },
      data: { usedAt: new Date() },
    });
    if (count === 0) return null;
    const record = await tx.staffToken.findUniqueOrThrow({ where: { tokenHash: hashToken(token) } });

    if (record.purpose === "RESET") {
      // The account may have been removed since the link was sent.
      const user = await tx.user.findFirst({ where: { email: record.email, role: "ADMIN" } });
      if (!user) return null;
      await tx.user.update({ where: { id: user.id }, data: { passwordHash } });
      await tx.session.deleteMany({ where: { userId: user.id } });
      return user.id;
    }
    const user = await tx.user.upsert({
      where: { email: record.email },
      update: { role: "ADMIN", passwordHash, name: record.name ?? undefined, suspendedAt: null },
      create: { email: record.email, role: "ADMIN", passwordHash, name: record.name },
    });
    await tx.session.deleteMany({ where: { userId: user.id } });
    return user.id;
  });
  if (!userId) return false;
  await createSession(userId);
  return true;
}
