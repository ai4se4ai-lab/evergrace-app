import "server-only";

import { occurrences, type Occurrence, type ScheduleEvent } from "./calendar";
import { prisma } from "./db";
import type { EventKind } from "./domain";
import { shiftDay } from "./practice";

const dayOf = (date: Date) => date.toISOString().slice(0, 10);

export async function getSchedule(): Promise<ScheduleEvent[]> {
  const rows = await prisma.scheduleEvent.findMany({
    include: { master: { select: { name: true } } },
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
  }));
}

/** What is on over the next two weeks, for the overview. */
export async function getComingUp(today: string, take = 4): Promise<Occurrence[]> {
  return occurrences(await getSchedule(), today, shiftDay(today, 14)).slice(0, take);
}
