"use client";

import { useEffect, useRef, useState } from "react";

import {
  clock, daysFrom, monthGrid, placeInColumns, repeats, say, shiftMonth, timesOf, WEEKDAYS, weekdayOf, type Occurrence,
} from "@/lib/calendar";
import { EVENT_KIND_LABEL } from "@/lib/domain";
import { cn } from "@/lib/utils";

export type ViewProps = {
  day: string;
  today: string;
  items: Occurrence[];
  onOpen: (item: Occurrence) => void;
  onAdd: (day: string, startMinute?: number) => void;
  onDay: (day: string, view: "week" | "month" | "list") => void;
  onDrop: (id: string, day: string, minute?: number) => void;
};

const longDay = (day: string) => say(day, { weekday: "long", month: "long", day: "numeric" });

function byDay(items: Occurrence[]): Map<string, Occurrence[]> {
  const map = new Map<string, Occurrence[]>();
  for (const item of items) map.set(item.day, [...(map.get(item.day) ?? []), item]);
  return map;
}

/** Classes have a square edge and events a dashed one, so colour is not the only sign. */
const TONE = {
  CLASS: "border-l-4 border-accent bg-accent-soft text-fg hover:bg-accent-soft/60",
  EVENT: "border-l-4 border-dashed border-success bg-success-soft text-fg hover:bg-success-soft/60",
};

const DRAGGED = "text/evergrace-event";
/** How far down the entry it was picked up, in pixels, so it lands where it looks like it will. */
const GRIP = "text/evergrace-grip";

/** Only one-off things can be dragged: moving "every Monday" by one day is unclear. */
function draggable(item: Occurrence) {
  if (item.event.everyWeeks > 0 || item.event.startsOn !== item.day) return {};
  return {
    draggable: true,
    onDragStart: (event: React.DragEvent) => {
      event.dataTransfer.setData(DRAGGED, item.event.id);
      event.dataTransfer.setData(GRIP, String(event.clientY - event.currentTarget.getBoundingClientRect().top));
      event.dataTransfer.effectAllowed = "move";
    },
  };
}

/** Somewhere a dragged event can be let go. */
function useDropZone(onDrop: (id: string, event: React.DragEvent) => void) {
  const [over, setOver] = useState(false);
  return {
    over,
    zone: {
      onDragOver: (event: React.DragEvent) => {
        if (!event.dataTransfer.types.includes(DRAGGED)) return;
        event.preventDefault();
        setOver(true);
      },
      onDragLeave: () => setOver(false),
      onDrop: (event: React.DragEvent) => {
        event.preventDefault();
        setOver(false);
        onDrop(event.dataTransfer.getData(DRAGGED), event);
      },
    },
  };
}

const describe = ({ event, day }: Occurrence) => `${longDay(day)}, ${timesOf(event)}, ${EVENT_KIND_LABEL[event.kind]}`;

/** What the place on the grid tells the eye, said for those who cannot see it. */
const Spoken = ({ item }: { item: Occurrence }) => <span className="sr-only">, {describe(item)}</span>;

function DayNumber({ day, today, onClick, muted }: { day: string; today: string; onClick: () => void; muted?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Schedule something on ${longDay(day)}`}
      aria-current={day === today ? "date" : undefined}
      className={cn(
        "flex h-8 min-w-8 self-center items-center justify-center rounded-full px-1.5 font-bold transition-colors",
        day === today ? "bg-accent text-onaccent hover:bg-accent-dark" : "hover:bg-accent-soft",
        muted && day !== today && "font-semibold text-muted",
      )}
    >
      {Number(day.slice(8))}
    </button>
  );
}

// --- month -----------------------------------------------------------------

export function MonthView({ tall, ...props }: ViewProps & { tall: boolean }) {
  const { day, items } = props;
  const days = monthGrid(day);
  const map = byDay(items);
  return (
    <div className={cn("flex flex-col overflow-hidden rounded-card border-2 border-line bg-surface", tall && "h-full")}>
      <div aria-hidden className="grid grid-cols-7 border-b-2 border-line text-center text-[0.9em] font-bold text-muted">
        {WEEKDAYS.map((name) => (
          <span key={name} className="overflow-hidden py-2.5">
            <span className="md:hidden">{name[0]}</span>
            <span className="hidden md:inline">{name.slice(0, 3)}</span>
          </span>
        ))}
      </div>
      <ol
        role="list"
        aria-label={say(day, { month: "long", year: "numeric" })}
        className={cn("m-0 grid flex-1 list-none grid-cols-7 p-0", tall ? "auto-rows-fr" : "auto-rows-[minmax(4.5rem,auto)] md:auto-rows-[minmax(7.5rem,auto)]")}
      >
        {days.map((on, index) => (
          <MonthDay key={on} {...props} brief={tall} on={on} index={index} found={map.get(on) ?? []} />
        ))}
      </ol>
    </div>
  );
}

const MOST_IN_A_DAY = 3;

function MonthDay({ brief, on, index, found, day, today, onOpen, onAdd, onDay, onDrop }: ViewProps & { brief: boolean; on: string; index: number; found: Occurrence[] }) {
  const { over, zone } = useDropZone((id) => onDrop(id, on));
  const outside = on.slice(0, 7) !== day.slice(0, 7);
  return (
    <li
      {...zone}
      className={cn(
        "flex min-w-0 flex-col gap-1 border-line p-1 transition-colors md:p-1.5",
        index % 7 !== 0 && "border-l",
        index >= 7 && "border-t",
        (outside || weekdayOf(on) > 4) && "bg-bg/60",
        over && "bg-accent-soft",
      )}
    >
      <DayNumber day={on} today={today} muted={outside} onClick={() => onAdd(on)} />
      {found.length > 0 ? (
        <button
          type="button"
          onClick={() => onDay(on, "list")}
          className="min-h-8 rounded-md bg-accent-soft font-bold text-accent-dark md:hidden"
        >
          {found.length}
          <span className="sr-only"> on {longDay(on)}</span>
        </button>
      ) : null}
      {found.slice(0, MOST_IN_A_DAY).map((item) => (
        <button
          key={item.event.id}
          type="button"
          {...draggable(item)}
          onClick={() => onOpen(item)}
          title={`${item.event.title}, ${describe(item)}`}
          className={cn("hidden rounded-md px-1.5 py-1 text-left text-[0.85em] leading-snug transition-colors", brief ? "gap-2 md:flex" : "md:block", TONE[item.event.kind])}
        >
          <span className="block min-w-0 flex-1 truncate font-bold">{item.event.title}</span>
          <span className="block flex-none truncate text-muted">{item.event.startMinute === null ? "All day" : clock(item.event.startMinute)}</span>
          <Spoken item={item} />
        </button>
      ))}
      {found.length > MOST_IN_A_DAY ? (
        <button type="button" onClick={() => onDay(on, "list")} className="hidden rounded px-1.5 py-1 text-left text-[0.85em] font-bold text-accent-dark hover:underline md:block">
          {found.length - MOST_IN_A_DAY} more<span className="sr-only"> on {longDay(on)}</span>
        </button>
      ) : null}
    </li>
  );
}

// --- week ------------------------------------------------------------------

const HOUR = 3.5; // rem, so it grows with the chosen text size

export function WeekView({ days, ...props }: ViewProps & { days: string[] }) {
  const { items, today, onOpen, onAdd } = props;
  const map = byDay(items);
  const timed = items.filter(({ event }) => event.startMinute !== null);
  // The working day, stretched to fit anything earlier or later.
  const first = Math.min(7, ...timed.map(({ event }) => Math.floor(event.startMinute! / 60)));
  const last = Math.max(20, ...timed.map(({ event }) => Math.ceil(event.endMinute! / 60)));
  const hours = Array.from({ length: last - first }, (_, index) => first + index);

  return (
    <div role="region" aria-label="Week" tabIndex={0} className="overflow-x-auto rounded-card border-2 border-line bg-surface">
      <div className="grid min-w-[860px] grid-cols-[4.5rem_repeat(7,minmax(0,1fr))]">
        <span className="border-b-2 border-line" />
        {days.map((on) => (
          <div key={on} className="flex flex-col gap-1 border-b-2 border-l border-line p-1.5">
            <span className="flex items-center gap-1 text-muted">
              <span className="font-bold">{say(on, { weekday: "short" })}</span>
              <DayNumber day={on} today={today} onClick={() => onAdd(on)} />
            </span>
            {(map.get(on) ?? []).filter(({ event }) => event.startMinute === null).map((item) => (
              <button
                key={item.event.id}
                type="button"
                {...draggable(item)}
                onClick={() => onOpen(item)}
                className={cn("rounded-md px-1.5 py-1 text-left text-[0.85em] font-bold", TONE[item.event.kind])}
              >
                {item.event.title}
                <Spoken item={item} />
              </button>
            ))}
          </div>
        ))}

        <div aria-hidden>
          {hours.map((hour) => (
            <div key={hour} style={{ height: `${HOUR}rem` }} className="border-t border-line px-1.5 pt-1 text-right text-[0.82em] text-muted">
              {clock(hour * 60)}
            </div>
          ))}
        </div>
        {days.map((on) => (
          <WeekDay key={on} {...props} on={on} first={first} hours={hours} found={(map.get(on) ?? []).filter(({ event }) => event.startMinute !== null)} />
        ))}
      </div>
    </div>
  );
}

function WeekDay({ on, first, hours, found, today, onOpen, onAdd, onDrop }: ViewProps & { on: string; first: number; hours: number[]; found: Occurrence[] }) {
  const column = useRef<HTMLDivElement>(null);
  // Pressing on an entry and letting go beside it also counts as a click here.
  const pressedHere = useRef(false);
  /** The quarter hour under the pointer. */
  const minuteAt = (y: number) => {
    const { top, height } = column.current!.getBoundingClientRect();
    const minute = first * 60 + ((y - top) / height) * hours.length * 60;
    return Math.max(0, Math.round(minute / 15) * 15);
  };
  const { over, zone } = useDropZone((id, event) => onDrop(id, on, minuteAt(event.clientY - Number(event.dataTransfer.getData(GRIP)))));
  const place = (minute: number) => `${((minute - first * 60) / 60) * HOUR}rem`;

  return (
    <div
      ref={column}
      {...zone}
      // A shortcut for the mouse; the day number above does the same by keyboard.
      onPointerDown={(event) => {
        pressedHere.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && pressedHere.current) onAdd(on, Math.floor(minuteAt(event.clientY) / 60) * 60);
      }}
      style={{ backgroundImage: `repeating-linear-gradient(var(--line) 0 1px, transparent 1px ${HOUR}rem)` }}
      className={cn("relative cursor-pointer border-l border-line", over ? "bg-accent-soft" : weekdayOf(on) > 4 && "bg-bg/60")}
    >
      {on === today ? <NowLine first={first} last={first + hours.length} /> : null}
      {placeInColumns(found).map(({ item, column: at, of }) => (
        <button
          key={item.event.id}
          type="button"
          {...draggable(item)}
          onClick={() => onOpen(item)}
          title={`${item.event.title}, ${describe(item)}`}
          style={{
            top: place(item.event.startMinute!),
            height: `max(1.6rem, ${((item.event.endMinute! - item.event.startMinute!) / 60) * HOUR}rem)`,
            left: `calc(${(at / of) * 100}% + 2px)`,
            width: `calc(${100 / of}% - 4px)`,
          }}
          className={cn("absolute flex flex-col overflow-hidden rounded-md px-1.5 py-1 text-left text-[0.85em] leading-tight transition-colors", TONE[item.event.kind])}
        >
          <span className="font-bold">{item.event.title}</span>
          <span className="text-muted">{clock(item.event.startMinute!)}</span>
          {item.event.location ? <span className="truncate text-muted">{item.event.location}</span> : null}
          <Spoken item={item} />
        </button>
      ))}
    </div>
  );
}

/** Drawn only in the browser, which knows the time where the viewer is. */
function NowLine({ first, last }: { first: number; last: number }) {
  const [minute, setMinute] = useState<number | null>(null);
  useEffect(() => {
    const read = () => setMinute(new Date().getHours() * 60 + new Date().getMinutes());
    read();
    const timer = setInterval(read, 60_000);
    return () => clearInterval(timer);
  }, []);
  if (minute === null || minute < first * 60 || minute > last * 60) return null;
  return (
    <span
      aria-hidden
      style={{ top: `${((minute - first * 60) / 60) * HOUR}rem` }}
      className="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-warn before:absolute before:-left-1 before:-top-1 before:h-2.5 before:w-2.5 before:rounded-full before:bg-warn"
    />
  );
}

// --- year ------------------------------------------------------------------

export function YearView({ day, today, items, onDay }: ViewProps) {
  const map = byDay(items);
  const months = Array.from({ length: 12 }, (_, index) => shiftMonth(`${day.slice(0, 4)}-01-01`, index));
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {months.map((month) => {
        const inMonth = (on: string) => on.slice(0, 7) === month.slice(0, 7);
        const count = items.filter((item) => inMonth(item.day)).length;
        return (
          <button
            key={month}
            type="button"
            onClick={() => onDay(month, "month")}
            className="flex flex-col rounded-card border-2 border-line bg-surface p-4 text-left transition-colors hover:border-accent"
          >
            <span className="mb-2 flex w-full items-baseline justify-between gap-2">
              <span className="font-display text-[1.15em] font-bold">{say(month, { month: "long" })}<span className="sr-only"> {day.slice(0, 4)}, {count} scheduled</span></span>
              <span aria-hidden className="text-[0.9em] text-muted">{count > 0 ? count : ""}</span>
            </span>
            <span aria-hidden className="grid w-full grid-cols-7 gap-0.5 text-center text-[13px]">
              {monthGrid(month).map((on) => (
                <span
                  key={on}
                  className={cn(
                    "flex aspect-square items-center justify-center rounded-md",
                    !inMonth(on) && "invisible",
                    map.has(on) && "bg-accent-soft font-bold text-accent-dark underline",
                    on === today && "bg-accent text-onaccent",
                  )}
                >
                  {Number(on.slice(8))}
                </span>
              ))}
            </span>
          </button>
        );
      })}
    </div>
  );
}

// --- list ------------------------------------------------------------------

export function ListView({ items, today, day, onOpen, onAdd }: ViewProps) {
  const map = byDay(items);
  const days = daysFrom(day, 30).filter((on) => map.has(on));
  if (days.length === 0) {
    return (
      <div className="rounded-card border-2 border-line bg-surface p-7">
        <p className="m-0 mb-3 text-muted">Nothing to show in these 30 days.</p>
        <button type="button" onClick={() => onAdd(day)} className="min-h-touch font-bold text-accent-dark underline">
          Schedule something on {longDay(day)}
        </button>
      </div>
    );
  }
  return (
    <ol role="list" className="m-0 grid list-none gap-4 p-0">
      {days.map((on) => (
        <li key={on} className="rounded-card border-2 border-line bg-surface p-4 sm:p-5">
          <h3 className="m-0 mb-3 text-[1.1em]">{on === today ? "Today, " : ""}{longDay(on)}</h3>
          <div className="grid gap-2">
            {map.get(on)!.map((item) => (
              <button
                key={item.event.id}
                type="button"
                onClick={() => onOpen(item)}
                className={cn("grid gap-x-5 rounded-md px-3.5 py-2.5 text-left transition-colors sm:grid-cols-[11rem_1fr]", TONE[item.event.kind])}
              >
                <span className="font-semibold">{timesOf(item.event)}</span>
                <span>
                  <strong>{item.event.title}</strong>
                  <span className="block text-[0.95em] text-muted">
                    {[EVENT_KIND_LABEL[item.event.kind], item.event.masterName, item.event.location, repeats(item.event)].filter(Boolean).join(" · ")}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </li>
      ))}
    </ol>
  );
}
