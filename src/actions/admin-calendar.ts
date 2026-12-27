"use server";

import { revalidatePath } from "next/cache";

import { audit } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { EVENT_KIND_LABEL, type EventKind } from "@/lib/domain";
import { reachableMembers } from "@/lib/notifications/audience";
import { containing } from "@/lib/utils";
import { calendarDaySchema, scheduleEventSchema } from "@/lib/validation";

import type { AdminResult } from "./admin";

const date = (day: string) => new Date(`${day}T00:00:00Z`);
const name = (event: { kind: string; title: string }) => `${EVENT_KIND_LABEL[event.kind as EventKind]}: ${event.title}`;

export async function saveScheduleEvent(input: unknown): Promise<AdminResult> {
  const staff = await requireAdmin();
  const parsed = scheduleEventSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const { id, ...event } = parsed.data;

  if (event.masterId && !(await prisma.master.findUnique({ where: { id: event.masterId } }))) {
    return { ok: false, message: "That instructor no longer exists. Choose another." };
  }
  const weekly = event.everyWeeks > 0;
  const allDay = event.startMinute === null;
  const data = {
    ...event,
    startsOn: date(event.startsOn),
    // Only a one-off, all-day event can last longer than its first day.
    endsOn: date(allDay && !weekly ? event.endsOn : event.startsOn),
    weekdays: weekly ? [...new Set(event.weekdays)].sort() : [],
    repeatUntil: weekly && event.repeatUntil ? date(event.repeatUntil) : null,
  };

  if (id) {
    // Days called off belong to the repeating version only.
    const { count } = await prisma.scheduleEvent.updateMany({ where: { id }, data: weekly ? data : { ...data, skipped: [] } });
    if (count === 0) return { ok: false, message: "Someone has deleted this. Close it and start again." };
  } else {
    await prisma.scheduleEvent.create({ data });
  }
  await audit(staff, id ? "Changed the calendar" : "Added to the calendar", name(event), event.startsOn);
  revalidatePath("/admin", "layout");
  return { ok: true, message: `Saved “${event.title}”.` };
}

export type Person = { id: string; name: string; email: string };

/** Members who match the search and aren't in this class yet. */
export async function findPeopleForClass(eventId: string, search: string): Promise<Person[]> {
  await requireAdmin();
  const text = String(search).trim().slice(0, 100);
  if (text.length < 2) return [];
  const contains = containing(text);
  const found = await prisma.user.findMany({
    where: {
      ...reachableMembers,
      classes: { none: { eventId: String(eventId) } },
      OR: [{ name: contains }, { email: contains }, { username: contains }],
    },
    select: { id: true, name: true, email: true },
    orderBy: [{ name: "asc" }, { email: "asc" }],
    take: 8,
  });
  return found.map((person) => ({ ...person, name: person.name ?? person.email }));
}

/** States the wanted result, so pressing twice is harmless. */
export async function setClassMember(eventId: string, userId: string, member: boolean): Promise<AdminResult> {
  const staff = await requireAdmin();
  const [event, person] = await Promise.all([
    prisma.scheduleEvent.findUnique({ where: { id: String(eventId) } }),
    prisma.user.findFirst({ where: { id: String(userId), role: "MEMBER" } }),
  ]);
  if (!event) return { ok: false, message: "That class is no longer on the calendar." };
  if (!person) return { ok: false, message: "That member no longer exists." };

  const key = { eventId: event.id, userId: person.id };
  const { count } = member
    ? await prisma.classMember.createMany({ data: [key], skipDuplicates: true })
    : await prisma.classMember.deleteMany({ where: key });
  if (count > 0) await audit(staff, member ? "Added to a class" : "Removed from a class", person.email, event.title);
  revalidatePath("/admin", "layout");
  const who = person.name ?? person.email;
  return { ok: true, message: member ? `Added ${who}.` : `Removed ${who}.` };
}

/** Calls off one day of something that repeats, leaving the rest. */
export async function skipScheduleDay(id: string, day: string): Promise<AdminResult> {
  const staff = await requireAdmin();
  const parsed = calendarDaySchema.safeParse(day);
  if (!parsed.success) return { ok: false, message: "Unknown day." };
  const event = await prisma.scheduleEvent.findUnique({ where: { id } });
  if (!event || event.everyWeeks === 0) return { ok: false, message: "This doesn’t repeat any more." };

  if (!event.skipped.includes(parsed.data)) {
    await prisma.scheduleEvent.update({ where: { id }, data: { skipped: { push: parsed.data } } });
  }
  await audit(staff, "Called off one day", name(event), parsed.data);
  revalidatePath("/admin", "layout");
  return { ok: true, message: `Called off “${event.title}” on ${parsed.data}.` };
}

export async function deleteScheduleEvent(id: string): Promise<AdminResult> {
  const staff = await requireAdmin();
  const event = await prisma.scheduleEvent.findUnique({ where: { id } });
  if (!event) return { ok: false, message: "This is already gone." };

  await prisma.scheduleEvent.delete({ where: { id } });
  await audit(staff, "Removed from the calendar", name(event));
  revalidatePath("/admin", "layout");
  return { ok: true, message: `Deleted “${event.title}”.` };
}
