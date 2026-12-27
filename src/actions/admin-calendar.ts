"use server";

import { revalidatePath } from "next/cache";

import { audit } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { EVENT_KIND_LABEL, type EventKind } from "@/lib/domain";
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
