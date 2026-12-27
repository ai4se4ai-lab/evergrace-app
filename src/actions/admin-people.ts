"use server";

import { revalidatePath } from "next/cache";

import { audit } from "@/lib/audit";
import { shortWhen } from "@/lib/calendar";
import { issueStaffToken, normalizeEmail, recentlyLeft, requireAdmin } from "@/lib/auth";
import { BillingError, grantComplimentaryPlan } from "@/lib/billing/service";
import { avatarKey } from "@/lib/avatars";
import { prisma } from "@/lib/db";
import { removeMedia } from "@/lib/media/storage";
import { emailConfigured } from "@/lib/env";
import { emailFailureNotice, staffEmailNotice } from "@/lib/setup";
import { PLAN_LABEL, PLANS, type Plan } from "@/lib/domain";
import { dispatchNow, publish, retryEvent } from "@/lib/events/outbox";
import type { AnnouncementAudience } from "@/lib/events/types";
import { audienceWhere } from "@/lib/notifications/audience";
import { getSchedule } from "@/lib/schedule";
import { announcementSchema, audienceSchema, staffInviteSchema } from "@/lib/validation";

import type { AdminResult } from "./admin";

// ---------------------------------------------------------------------------
// Members. Every action here can be undone; deleting is left to the member.
// ---------------------------------------------------------------------------

export async function setMemberPlan(userId: string, plan: Plan): Promise<AdminResult> {
  const staff = await requireAdmin();
  if (!PLANS.includes(plan)) return { ok: false, message: "Unknown plan." };
  const member = await prisma.user.findFirst({ where: { id: userId, role: "MEMBER" } });
  if (!member) return { ok: false, message: "Unknown member." };

  try {
    await grantComplimentaryPlan(userId, plan);
  } catch (error) {
    if (error instanceof BillingError) return { ok: false, message: error.message };
    throw error;
  }
  await audit(staff, "Set a member’s plan", member.email, PLAN_LABEL[plan]);
  revalidatePath(`/admin/users/${userId}`);
  return { ok: true, message: `${member.name ?? member.email} is now on the ${PLAN_LABEL[plan]} plan, at no charge.` };
}

export async function setMemberSuspended(userId: string, suspended: boolean): Promise<AdminResult> {
  const staff = await requireAdmin();
  const member = await prisma.user.findFirst({ where: { id: userId, role: "MEMBER" } });
  if (!member) return { ok: false, message: "Unknown member." };

  await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: { suspendedAt: suspended ? new Date() : null },
    }),
    ...(suspended ? [prisma.session.deleteMany({ where: { userId } })] : []),
  ]);
  await audit(staff, suspended ? "Suspended a member" : "Restored a member", member.email);
  revalidatePath(`/admin/users/${userId}`);
  return {
    ok: true,
    message: suspended
      ? "Suspended. They are signed out and cannot sign in until restored."
      : "Restored. They can sign in again.",
  };
}

// ---------------------------------------------------------------------------
// Staff
// ---------------------------------------------------------------------------

export async function inviteStaff(input: unknown): Promise<AdminResult & { devUrl?: string }> {
  const staff = await requireAdmin();
  const parsed = staffInviteSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const email = normalizeEmail(parsed.data.email);

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing?.role === "ADMIN") return { ok: false, message: "They already have a staff account." };
  if (existing) {
    return {
      ok: false,
      message: "That address belongs to a member. Use a separate work address, so their health data stays theirs.",
    };
  }

  if (await recentlyLeft(email)) {
    return { ok: false, message: "An account moved away from that address in the last week. Please try again later." };
  }

  let link;
  try {
    link = await issueStaffToken("INVITE", email, parsed.data.name);
  } catch (error) {
    console.error("[staff] invitation email failed:", error);
    return {
      ok: false,
      message: "The invitation email couldn’t be sent. Check the email settings and try again.",
      setup: emailFailureNotice(error)
        ? {
            title: "The email settings aren’t working",
            message:
              "The mail server couldn’t be reached by that name, or refused the user name and password. Check these settings; the server’s log has the details.",
            settings: ["SMTP_HOST", "SMTP_USER", "SMTP_PASS"],
          }
        : undefined,
    };
  }
  const { delivered, devUrl } = link;
  await audit(staff, "Invited staff", email);
  revalidatePath("/admin/staff");
  return {
    ok: true,
    devUrl,
    message: delivered
      ? `Invitation sent to ${email}. It works for 72 hours.`
      : "The invitation was made, but not emailed.",
    setup: delivered
      ? undefined
      : staffEmailNotice(
          "The invitation was made, but no email was sent. Its link is in the server’s log. Once email is set up, cancel this invitation and send it again.",
        ),
  };
}

export async function cancelInvite(id: string): Promise<AdminResult> {
  const staff = await requireAdmin();
  const invite = await prisma.staffToken.findFirst({ where: { id, purpose: "INVITE", usedAt: null } });
  if (!invite) return { ok: false, message: "That invitation is no longer open." };
  await prisma.staffToken.delete({ where: { id } });
  await audit(staff, "Cancelled an invitation", invite.email);
  revalidatePath("/admin/staff");
  return { ok: true, message: `Cancelled the invitation to ${invite.email}.` };
}

export async function removeStaff(userId: string): Promise<AdminResult> {
  const staff = await requireAdmin();
  if (userId === staff.id) {
    return { ok: false, message: "You can’t remove your own account. Ask a colleague." };
  }
  const removed = await prisma.$transaction(async (tx) => {
    // Lock every staff row, so two people cannot remove each other at once.
    const rows = await tx.$queryRaw<{ id: string; email: string; avatar: string | null }[]>`
      SELECT "id", "email", "avatar" FROM "User" WHERE "role" = 'ADMIN' ORDER BY "id" FOR UPDATE`;
    const target = rows.find((row) => row.id === userId);
    if (!target || !rows.some((row) => row.id === staff.id)) return null;
    await tx.staffToken.deleteMany({ where: { email: target.email } });
    await tx.user.delete({ where: { id: userId } });
    return target;
  });
  if (!removed) return { ok: false, message: "Unknown staff account." };
  await removeMedia("avatars", avatarKey(removed.avatar));
  await audit(staff, "Removed staff", removed.email);
  revalidatePath("/admin/staff");
  return { ok: true, message: `${removed.email} no longer has access.` };
}

// ---------------------------------------------------------------------------
// Announcements and deliveries
// ---------------------------------------------------------------------------

type Audience = { audience: AnnouncementAudience; audienceValue?: string };

/** What an audience is called, or why it can't be written to. */
async function nameAudience({ audience, audienceValue }: Audience): Promise<{ label: string } | { problem: string }> {
  if (audience === "PLAN") {
    if (!PLANS.includes(audienceValue as Plan)) return { problem: "Unknown plan." };
    return { label: `${PLAN_LABEL[audienceValue as Plan]} plan` };
  }
  if (audience === "CATEGORY") {
    const category = await prisma.category.findUnique({ where: { id: audienceValue } });
    return category ? { label: `Followers of ${category.name}` } : { problem: "Unknown focus area." };
  }
  if (audience === "CLASS") {
    const [event] = await getSchedule(audienceValue);
    if (!event) return { problem: "That class is no longer on the calendar." };
    if (event.people === 0) return { problem: `Nobody is on the list for “${event.title}” yet. Add people to it first.` };
    const reachable = await prisma.user.count({
      where: {
        AND: [
          audienceWhere(audience, audienceValue),
          { OR: [{ notifyInApp: true }, ...(emailConfigured() ? [{ notifyEmail: true }] : [])] },
        ],
      },
    });
    if (reachable === 0) {
      return { problem: `Nobody in “${event.title}” would get this: they are suspended or have turned announcements off.` };
    }
    return { label: `People in ${event.title} (${shortWhen(event)})` };
  }
  return { label: "All members" };
}

export type Reach = { people: number; inApp: number; email: number; neither: number; emailReady: boolean };

/** How an announcement would arrive, so staff know before they send it. */
export async function announcementReach(input: unknown): Promise<Reach | null> {
  await requireAdmin();
  const parsed = audienceSchema.safeParse(input);
  if (!parsed.success) return null;
  const who = audienceWhere(parsed.data.audience, parsed.data.audienceValue);
  const [people, inApp, email, neither] = await Promise.all(
    [{}, { notifyInApp: true }, { notifyEmail: true }, { notifyInApp: false, notifyEmail: false }].map((choice) =>
      prisma.user.count({ where: { AND: [who, choice] } }),
    ),
  );
  return { people, inApp, email, neither, emailReady: emailConfigured() };
}

export async function sendAnnouncement(input: unknown): Promise<AdminResult> {
  const staff = await requireAdmin();
  const parsed = announcementSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const { title, body, audience } = parsed.data;
  const audienceValue = audience === "ALL" ? undefined : parsed.data.audienceValue;

  const named = await nameAudience({ audience, audienceValue });
  if ("problem" in named) return { ok: false, message: named.problem };
  const audienceLabel = named.label;

  const { announcementId, eventId } = await prisma.$transaction(async (tx) => {
    const row = await tx.announcement.create({
      data: { title, body, audience, audienceValue, audienceLabel, createdById: staff.id },
    });
    const event = await publish(tx, { type: "ANNOUNCEMENT", announcementId: row.id, title, body, audience, audienceValue });
    return { announcementId: row.id, eventId: event };
  });
  const results = await dispatchNow(eventId);
  // A missing result failed and will be tried again, so its number isn't known yet.
  const inAppCount = results["in-app"];
  const emailCount = emailConfigured() ? results["email-fan-out"] : 0;
  await prisma.announcement.update({ where: { id: announcementId }, data: { inAppCount, emailCount } });
  await audit(staff, "Sent an announcement", title, audienceLabel);
  revalidatePath("/admin/announcements");
  return {
    ok: true,
    message:
      inAppCount === undefined || emailCount === undefined
        ? "Sent. Part of it is taking longer and will be tried again."
        : `Sent. ${inAppCount} in notifications, ${emailCount} by email.`,
    setup: emailConfigured()
      ? undefined
      : staffEmailNotice(
          "The announcement is in members’ notifications, but those who asked for email won’t get one.",
        ),
  };
}

export async function retryDelivery(eventId: string): Promise<AdminResult> {
  await requireAdmin();
  const found = await retryEvent(eventId);
  revalidatePath("/admin/activity");
  return found ? { ok: true, message: "Trying again." } : { ok: false, message: "Nothing to retry." };
}
