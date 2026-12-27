/** Practice time, streaks and weekly totals (docs/specs PRA-1, PRA-2). Pure. */

const DEFAULT_CREDIT = 30;
const MAX_GAP_SECONDS = 120;

/**
 * How much of a player's claim to believe. The player reports seconds played
 * since its last report; that cannot honestly exceed twice the time elapsed
 * (playback goes up to 1.5x). With no recent report to compare against, one
 * heartbeat's worth is credited.
 */
export function creditedSeconds(claimed: number, lastReport: Date | null, now: Date): number {
  const elapsed = lastReport ? (now.getTime() - lastReport.getTime()) / 1000 : Infinity;
  const cap = elapsed <= MAX_GAP_SECONDS ? elapsed * 2 : DEFAULT_CREDIT;
  return Math.max(0, Math.min(Math.round(claimed), Math.floor(cap)));
}

export function normalizeTimezone(name: string | null | undefined): string {
  if (!name) return "UTC";
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: name });
    return name;
  } catch {
    return "UTC";
  }
}

/** The calendar date, as YYYY-MM-DD, that `at` falls on in `timezone`. */
export function localDay(at: Date, timezone: string): string {
  // en-CA formats dates as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: normalizeTimezone(timezone),
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(at);
}

export function localHour(at: Date, timezone: string): number {
  return Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: normalizeTimezone(timezone),
      hour: "2-digit",
      hourCycle: "h23",
    }).format(at),
  );
}

export function shiftDay(day: string, by: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + by);
  return date.toISOString().slice(0, 10);
}

/** Consecutive days ending today, or yesterday if today has no practice yet. */
export function streakFromDays(days: string[], today: string): number {
  const practised = new Set(days);
  let cursor = practised.has(today) ? today : shiftDay(today, -1);
  let streak = 0;
  while (practised.has(cursor)) {
    streak += 1;
    cursor = shiftDay(cursor, -1);
  }
  return streak;
}

/** "Dec 20" */
const shortDay = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** Totals for each seven days up to today, named by the day they began. */
export function weeklyMinutes(
  rows: { day: string; seconds: number }[],
  today: string,
  weeks = 8,
): { week: string; minutes: number }[] {
  return Array.from({ length: weeks }, (_, index) => {
    const end = shiftDay(today, -(weeks - 1 - index) * 7);
    const start = shiftDay(end, -6);
    const seconds = rows
      .filter((row) => row.day >= start && row.day <= end)
      .reduce((sum, row) => sum + row.seconds, 0);
    return { week: shortDay(start), minutes: Math.round(seconds / 60) };
  });
}

/** This week's minutes against last week's, in words. */
export function change(now: number, before: number): string {
  if (now === before) return now === 0 ? "None last week either" : "The same as last week";
  return `${Math.abs(now - before).toLocaleString("en-US")} ${now > before ? "more" : "fewer"} than last week`;
}
