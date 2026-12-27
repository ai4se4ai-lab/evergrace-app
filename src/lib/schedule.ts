import "server-only";

import { occurrences, type Occurrence, type ScheduleEvent } from "./calendar";
import { prisma } from "./db";
import type { EventKind } from "./domain";
import { shiftDay } from "./practice";

const dayOf = (date: Date) => date.toISOString().slice(0, 10);

export async function getSchedule(id?: string): Promise<ScheduleEvent[]> {
  const rows = await prisma.scheduleEvent.findMany({
    where: { id },
    include: { master: { select: { name: true } }, _count: { select: { people: true } } },
    orderBy: { startsOn: "asc" },
  });
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind as EventKind,
    title: row.title,
    notes: row.notes,
    location: row.location,
    masterId: row.masterId,
    masterName: row.master?.name ?? null,
    startsOn: dayOf(row.startsOn),
    endsOn: dayOf(row.endsOn),
    startMinute: row.startMinute,
    endMinute: row.endMinute,
    everyWeeks: row.everyWeeks,
    weekdays: row.weekdays,
    repeatUntil: row.repeatUntil ? dayOf(row.repeatUntil) : null,
    skipped: row.skipped,
    people: row._count.people,
  }));
}

/**
 * Classes and events worth writing to: anything ahead, or finished in the last
 * month. One asked for by id is always among them, however old.
 */
export async function getWritableClasses(today: string, askedFor?: string): Promise<ScheduleEvent[]> {
  const since = shiftDay(today, -30);
  const events = (await getSchedule()).filter(
    (event) =>
      event.id === askedFor || (event.everyWeeks > 0 ? (event.repeatUntil ?? today) : event.endsOn) >= since,
  );
  return events.sort((a, b) => a.title.localeCompare(b.title) || a.startsOn.localeCompare(b.startsOn));
}

/** What is on over the next two weeks, for the overview. */
export async function getComingUp(today: string, take = 4): Promise<Occurrence[]> {
  return occurrences(await getSchedule(), today, shiftDay(today, 14)).slice(0, take);
}
