/** Calendar arithmetic. Pure; days are YYYY-MM-DD and times are minutes after midnight. */

import type { EventKind } from "./domain";
import { shiftDay } from "./practice";

export type ScheduleEvent = {
  id: string;
  kind: EventKind;
  title: string;
  notes: string;
  location: string;
  masterId: string | null;
  masterName: string | null;
  startsOn: string;
  endsOn: string;
  startMinute: number | null;
  endMinute: number | null;
  /** 0 happens once. */
  everyWeeks: number;
  /** 0 is Monday. */
  weekdays: number[];
  repeatUntil: string | null;
  skipped: string[];
  /** How many members are on its list. */
  people: number;
};

/** One day on which an event happens. A three-day event has three. */
export type Occurrence = { event: ScheduleEvent; day: string };

export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const at = (day: string) => new Date(`${day}T00:00:00Z`);
const daysBetween = (from: string, to: string) => Math.round((+at(to) - +at(from)) / 86_400_000);

/** 0 is Monday. */
export const weekdayOf = (day: string) => (at(day).getUTCDay() + 6) % 7;
export const startOfWeek = (day: string) => shiftDay(day, -weekdayOf(day));
export const isDay = (text: string | undefined): text is string =>
  /^\d{4}-\d{2}-\d{2}$/.test(text ?? "") && !Number.isNaN(+at(text!)) && at(text!).toISOString().startsWith(text!);

export const daysFrom = (first: string, count: number) =>
  Array.from({ length: count }, (_, index) => shiftDay(first, index));

/** The first of the month, `by` months away. */
export function shiftMonth(day: string, by: number): string {
  const [year, month] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + by, 1)).toISOString().slice(0, 10);
}

/** Whole weeks covering the month, Monday first. */
export function monthGrid(day: string): string[] {
  const first = startOfWeek(shiftMonth(day, 0));
  const last = shiftDay(shiftMonth(day, 1), -1);
  return daysFrom(first, Math.ceil((daysBetween(first, last) + 1) / 7) * 7);
}

/** Everything that happens from one day to another, both included, in order. */
export function occurrences(events: ScheduleEvent[], from: string, to: string): Occurrence[] {
  const found: Occurrence[] = [];
  for (const event of events) {
    const last = event.everyWeeks > 0 ? (event.repeatUntil ?? to) : event.endsOn;
    const week = startOfWeek(event.startsOn);
    const end = last < to ? last : to;
    for (let day = event.startsOn > from ? event.startsOn : from; day <= end; day = shiftDay(day, 1)) {
      if (event.skipped.includes(day)) continue;
      const happens =
        event.everyWeeks === 0 ||
        (event.weekdays.includes(weekdayOf(day)) &&
          (daysBetween(week, startOfWeek(day)) / 7) % event.everyWeeks === 0);
      if (happens) found.push({ event, day });
    }
  }
  return found.sort(
    (a, b) =>
      a.day.localeCompare(b.day) ||
      (a.event.startMinute ?? -1) - (b.event.startMinute ?? -1) ||
      a.event.title.localeCompare(b.event.title),
  );
}

/**
 * Side-by-side places for timed events that overlap on one day. `of` is how many
 * columns their group needs, so an event that overlaps nothing keeps full width.
 */
export function placeInColumns(items: Occurrence[]): { item: Occurrence; column: number; of: number }[] {
  const placed: { item: Occurrence; column: number; of: number }[] = [];
  let group: typeof placed = [];
  let ends: number[] = [];
  const close = () => {
    for (const place of group) place.of = ends.length;
    placed.push(...group);
    group = [];
    ends = [];
  };
  for (const item of items) {
    const start = item.event.startMinute ?? 0;
    if (group.length > 0 && ends.every((end) => end <= start)) close();
    let column = ends.findIndex((end) => end <= start);
    if (column < 0) column = ends.length;
    ends[column] = item.event.endMinute ?? start;
    group.push({ item, column, of: 1 });
  }
  close();
  return placed;
}

// --- words -----------------------------------------------------------------

/** 9:30 am */
export function clock(minute: number): string {
  const hour = Math.floor(minute / 60);
  const rest = minute % 60;
  return `${hour % 12 || 12}${rest ? `:${String(rest).padStart(2, "0")}` : ""} ${hour < 12 ? "am" : "pm"}`;
}

/** 09:30, as time fields want it. */
export const toField = (minute: number) =>
  `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
export function fromField(text: string): number | null {
  const match = /^(\d{2}):(\d{2})/.exec(text);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

export const say = (day: string, options: Intl.DateTimeFormatOptions) =>
  at(day).toLocaleDateString("en-US", { ...options, timeZone: "UTC" });

export function timesOf(event: ScheduleEvent): string {
  return event.startMinute === null || event.endMinute === null
    ? "All day"
    : `${clock(event.startMinute)} to ${clock(event.endMinute)}`;
}

/** "Mon, Wed 10 am" or "Jan 9, 10 am": enough to tell two classes with one name apart. */
export function shortWhen(event: Pick<ScheduleEvent, "everyWeeks" | "weekdays" | "startsOn" | "startMinute">): string {
  const time = event.startMinute === null ? null : clock(event.startMinute);
  if (event.everyWeeks === 0) {
    return [say(event.startsOn, { month: "short", day: "numeric" }), time].filter(Boolean).join(", ");
  }
  const days = [...event.weekdays].sort().map((index) => WEEKDAYS[index].slice(0, 3)).join(", ");
  return [days, time].filter(Boolean).join(" ");
}

/** "Every 2 weeks on Monday and Friday, until January 9, 2027", or null when it happens once. */
export function repeats(event: Pick<ScheduleEvent, "everyWeeks" | "weekdays" | "repeatUntil">): string | null {
  if (event.everyWeeks === 0) return null;
  const names = new Intl.ListFormat("en-US").format([...event.weekdays].sort().map((index) => WEEKDAYS[index]));
  const every = event.everyWeeks === 1 ? "Every week" : `Every ${event.everyWeeks} weeks`;
  const until = event.repeatUntil
    ? `, until ${say(event.repeatUntil, { month: "long", day: "numeric", year: "numeric" })}`
    : "";
  return `${every} on ${names}${until}`;
}
