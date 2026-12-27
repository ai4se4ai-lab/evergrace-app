"use client";

import Link from "next/link";

import { say, timesOf, type Occurrence } from "@/lib/calendar";
import { useToday } from "@/lib/use-today";

/** The next few classes and events. `items` starts a day early, for viewers whose day is behind. */
export function ComingUp({ items, serverDay }: { items: Occurrence[]; serverDay: string }) {
  const today = useToday(serverDay);
  const next = items.filter(({ day }) => day >= today).slice(0, 4);
  if (next.length === 0) return <p className="m-0 text-muted">Nothing is scheduled in the next two weeks.</p>;
  return (
    <ul role="list" className="-mx-2 m-0 flex list-none flex-col gap-1 p-0">
      {next.map(({ event, day }) => (
        <li key={`${event.id}${day}`}>
          <Link
            href={`/admin/calendar?view=week&date=${day}`}
            className="flex min-h-touch items-center gap-3 rounded-control px-2 py-2 text-fg transition-colors hover:bg-accent-soft"
          >
            <span className="w-14 flex-none rounded-control bg-accent-soft py-1 text-center text-accent-dark">
              <span className="block text-[0.82em] font-semibold">
                {day === today ? "Today" : say(day, { weekday: "short" })}
              </span>
              <span className="block font-bold leading-tight">{Number(day.slice(8))}</span>
            </span>
            <span className="min-w-0">
              <strong className="block">{event.title}</strong>
              <span className="block text-[0.92em] text-muted">{timesOf(event)}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
