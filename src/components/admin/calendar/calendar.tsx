"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";

import { saveScheduleEvent } from "@/actions/admin-calendar";
import { ActionMessage, type ActionOutcome } from "@/components/admin/action-message";
import { EventDialog, type Draft } from "@/components/admin/calendar/event-dialog";
import { ListView, MonthView, WeekView, YearView, type ViewProps } from "@/components/admin/calendar/views";
import { useDataRefresh } from "@/components/admin/use-data-refresh";
import { ChevronLeftIcon, ChevronRightIcon, FullscreenIcon, PlusIcon } from "@/components/icons";
import { Button, buttonClass } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import {
  daysFrom, monthGrid, occurrences, say, shiftMonth, startOfWeek, timesOf, type Occurrence, type ScheduleEvent,
} from "@/lib/calendar";
import { EVENT_KIND_LABEL, EVENT_KINDS, type EventKind } from "@/lib/domain";
import { shiftDay } from "@/lib/practice";
import { useToday } from "@/lib/use-today";
import { cn } from "@/lib/utils";

const VIEWS = ["week", "month", "year", "list"] as const;
type View = (typeof VIEWS)[number];
const VIEW_LABEL: Record<View, string> = { week: "Week", month: "Month", year: "Year", list: "List" };
const DAYS_LISTED = 30;

/** The first and last day a view shows. */
function rangeOf(view: View, day: string): [string, string] {
  if (view === "week") return [startOfWeek(day), shiftDay(startOfWeek(day), 6)];
  if (view === "list") return [day, shiftDay(day, DAYS_LISTED - 1)];
  if (view === "year") return [`${day.slice(0, 4)}-01-01`, `${day.slice(0, 4)}-12-31`];
  const grid = monthGrid(day);
  return [grid[0], grid[grid.length - 1]];
}

function move(view: View, day: string, by: 1 | -1): string {
  if (view === "week") return shiftDay(day, by * 7);
  if (view === "list") return shiftDay(day, by * DAYS_LISTED);
  return shiftMonth(day, by * (view === "year" ? 12 : 1));
}

function titleOf(view: View, day: string): string {
  if (view === "year") return day.slice(0, 4);
  if (view === "month") return say(day, { month: "long", year: "numeric" });
  const [from, to] = rangeOf(view, day);
  const sameYear = from.slice(0, 4) === to.slice(0, 4);
  return `${say(from, { month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }) })} – ${say(to, { month: "short", day: "numeric", year: "numeric" })}`;
}

export function Calendar({
  events,
  masters,
  today: serverDay,
  initialDay,
  initialView,
  asked,
}: {
  events: ScheduleEvent[];
  masters: { id: string; name: string }[];
  today: string;
  initialDay: string | null;
  initialView?: string;
  /** What the address asked to open. A new object each time a link leads here. */
  asked: { event?: string; create: boolean };
}) {
  const refresh = useDataRefresh();
  const today = useToday(serverDay);
  const [view, setView] = useState<View>(VIEWS.find((name) => name === initialView) ?? "month");
  // Until a day is chosen, today, even if the server had it wrong.
  const [chosen, setDay] = useState(initialDay);
  const day = chosen ?? today;
  const [hidden, setHidden] = useState<EventKind[]>([]);
  const [text, setText] = useState("");
  const [full, setFull] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [outcome, setOutcome] = useState<ActionOutcome>(null);
  const [moving, startMoving] = useTransition();

  useEffect(() => {
    const event = events.find(({ id }) => id === asked.event);
    if (event) {
      setDay(event.startsOn);
      setDraft({ event, day: event.startsOn });
    } else if (asked.create) {
      setDraft({ day: today });
    }
  }, [asked, events, today]);

  // The address follows the screen, so a view can be bookmarked or sent.
  useEffect(() => {
    // A moment later, because on a fresh load Next.js is not yet listening. It
    // would keep the old address, and open what it asked for again after saving.
    const timer = setTimeout(() => {
      const url = `/admin/calendar?view=${view}&date=${day}`;
      if (url !== location.pathname + location.search) window.history.replaceState(null, "", url);
    });
    return () => clearTimeout(timer);
  }, [view, day, asked]);

  const [from, to] = rangeOf(view, day);
  const wanted = text.trim().toLowerCase();
  const matching = useMemo(
    () =>
      wanted
        ? events.filter((event) =>
            [event.title, event.location, event.masterName ?? "", event.notes].join(" ").toLowerCase().includes(wanted),
          )
        : events,
    [events, wanted],
  );
  const inRange = useMemo(() => occurrences(matching, from, to), [matching, from, to]);
  const shown = inRange.filter(({ event }) => !hidden.includes(event.kind));
  const upNext = useMemo(() => occurrences(events, today, shiftDay(today, 59)).slice(0, 5), [events, today]);

  // --- full screen ---------------------------------------------------------
  // The whole page goes full screen and the calendar covers it: were the
  // calendar itself the full-screen element, dialogs would open behind it.
  const toggleFull = useCallback(() => {
    if (full) {
      if (document.fullscreenElement) void document.exitFullscreen();
      setFull(false);
    } else {
      // Refused on some phones, where covering the page still helps.
      document.documentElement.requestFullscreen?.().catch(() => undefined);
      setFull(true);
    }
  }, [full]);

  useEffect(() => {
    const onChange = () => {
      if (!document.fullscreenElement) setFull(false);
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  // Leaving the page leaves full screen as well.
  useEffect(() => () => {
    if (document.fullscreenElement) void document.exitFullscreen();
  }, []);

  useEffect(() => {
    if (!full) return undefined;
    document.body.style.overflow = "hidden";
    return () => void (document.body.style.overflow = "");
  }, [full]);

  // --- keyboard ------------------------------------------------------------
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement;
      if (target.closest("input, textarea, select, [contenteditable], [role=dialog], [role=radiogroup]")) return;
      if (document.querySelector("[role=dialog]")) return;
      const action = {
        w: () => setView("week"), m: () => setView("month"), y: () => setView("year"), l: () => setView("list"),
        t: () => setDay(today), n: () => setDraft({ day }), f: toggleFull,
        arrowleft: () => setDay(move(view, day, -1)), arrowright: () => setDay(move(view, day, 1)),
        ...(full ? { escape: toggleFull } : {}),
      }[event.key.toLowerCase()];
      if (!action) return;
      event.preventDefault();
      action();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [day, full, today, toggleFull, view]);

  // Good news clears itself; a problem stays until the next change.
  useEffect(() => {
    if (!outcome?.ok) return undefined;
    const timer = setTimeout(() => setOutcome(null), 8000);
    return () => clearTimeout(timer);
  }, [outcome]);

  // --- changes -------------------------------------------------------------
  function done(result: ActionOutcome) {
    setOutcome(result);
    if (result?.ok) {
      setDraft(null);
      refresh();
    }
  }

  /** Dropped on another day, and in the week view at another time. */
  function drop(id: string, toDay: string, toMinute?: number) {
    const event = events.find((candidate) => candidate.id === id);
    if (!event || event.everyWeeks > 0) return;
    const { startMinute: start, endMinute: end } = event;
    const length = start !== null && end !== null ? end - start : 0;
    const newStart = start === null || toMinute === undefined ? start : Math.min(toMinute, 24 * 60 - 1 - length);
    if (toDay === event.startsOn && newStart === start) return;
    const span = (Date.parse(event.endsOn) - Date.parse(event.startsOn)) / 86_400_000;
    startMoving(async () =>
      done(
        await saveScheduleEvent({
          ...event,
          startsOn: toDay,
          endsOn: shiftDay(toDay, span),
          startMinute: newStart,
          endMinute: newStart === null ? null : newStart + length,
        }),
      ),
    );
  }

  const props: ViewProps = {
    day,
    today,
    items: shown,
    onOpen: ({ event, day: on }: Occurrence) => setDraft({ event, day: on }),
    onAdd: (on, startMinute) => setDraft({ day: on, startMinute }),
    onDay: (on, next) => {
      setDay(on);
      setView(next);
    },
    onDrop: drop,
  };

  return (
    <div
      className={cn(full && "fixed inset-0 z-[45] flex flex-col overflow-y-auto bg-bg p-4 sm:p-6")}
    >
      <div className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-3">
        <div className="flex items-center gap-2">
          <NavButton label="Earlier" onClick={() => setDay(move(view, day, -1))}><ChevronLeftIcon size={20} /></NavButton>
          <Button variant="outline" size="sm" onClick={() => setDay(today)}>Today</Button>
          <NavButton label="Later" onClick={() => setDay(move(view, day, 1))}><ChevronRightIcon size={20} /></NavButton>
        </div>
        <h2 aria-live="polite" className="m-0 mr-auto text-[1.5em] leading-tight">{titleOf(view, day)}</h2>

        <div role="group" aria-label="View" className="flex flex-wrap rounded-control border-2 border-line bg-surface p-0.5">
          {VIEWS.map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={view === name}
              onClick={() => setView(name)}
              className={cn(
                "min-h-touch rounded-[7px] px-3.5 font-bold transition-colors sm:px-4",
                view === name ? "bg-accent text-onaccent" : "text-muted hover:bg-accent-soft",
              )}
            >
              {VIEW_LABEL[name]}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" aria-pressed={full} onClick={toggleFull}>
            <FullscreenIcon /> {full ? "Exit full screen" : "Full screen"}
          </Button>
          <Button size="sm" onClick={() => setDraft({ day })}>
            <PlusIcon /> Schedule
          </Button>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2.5">
        {EVENT_KINDS.map((kind) => {
          const on = !hidden.includes(kind);
          return (
            <button
              key={kind}
              type="button"
              aria-pressed={on}
              onClick={() => setHidden(on ? [...hidden, kind] : hidden.filter((item) => item !== kind))}
              className={cn(
                "flex min-h-touch items-center gap-2.5 rounded-full border-2 px-4 font-bold transition-colors",
                on ? "border-line bg-surface" : "border-dashed border-line text-muted line-through",
              )}
            >
              <span aria-hidden className={cn("h-3.5 w-3.5", kind === "CLASS" ? "rounded-[4px] bg-accent" : "rounded-full bg-success")} />
              {kind === "CLASS" ? "Classes" : "Events"} ({inRange.filter(({ event }) => event.kind === kind).length})
            </button>
          );
        })}
        <Input
          type="search"
          aria-label="Find on the calendar"
          placeholder="Find a class or event"
          maxLength={80}
          value={text}
          onChange={(event) => setText(event.target.value)}
          className="min-w-0 flex-1 basis-full bg-surface py-2 sm:max-w-[320px] sm:basis-0"
        />
        {moving ? <span role="status" className="text-muted">Moving…</span> : null}
      </div>

      {/* Floats, so the days do not jump under the pointer when it appears. */}
      {outcome && !draft ? (
        <div className="animate-fadeup pointer-events-none fixed inset-x-4 bottom-5 z-50 mx-auto w-fit max-w-[560px] rounded-control shadow-modal [&>div]:mb-0">
          <ActionMessage outcome={outcome} />
        </div>
      ) : null}

      <div className={cn("grid items-start gap-6", !full && "2xl:grid-cols-[1fr_280px]", full && "min-h-0 flex-1 items-stretch")}>
        <div className="min-w-0">
          {view === "month" ? <MonthView {...props} tall={full} /> : null}
          {view === "week" ? <WeekView {...props} days={daysFrom(from, 7)} /> : null}
          {view === "year" ? <YearView {...props} /> : null}
          {view === "list" ? <ListView {...props} /> : null}
          {shown.length === 0 && view !== "list" ? (
            <p role="status" className="m-0 mt-4 text-muted">
              {wanted || hidden.length > 0
                ? "Nothing here matches. Clear the search or show both types."
                : "Nothing is scheduled here yet. Choose a day to add something."}
            </p>
          ) : null}
        </div>

        {full ? null : (
          <aside aria-label="Up next" className="rounded-card border-2 border-line bg-surface p-5">
            <h2 className="m-0 mb-3 text-[1.2em]">Up next</h2>
            {upNext.length === 0 ? <p className="m-0 text-muted">Nothing in the next 60 days.</p> : null}
            <ul role="list" className="-mx-2 m-0 grid list-none gap-1 p-0 sm:grid-cols-2 2xl:grid-cols-1">
              {upNext.map((item) => (
                <li key={`${item.event.id}${item.day}`}>
                  <button type="button" onClick={() => props.onOpen(item)} className="w-full rounded-control px-2 py-2 text-left transition-colors hover:bg-accent-soft">
                    <strong className="block">{item.event.title}</strong>
                    <span className="block text-[0.92em] text-muted">
                      {EVENT_KIND_LABEL[item.event.kind]}, {item.day === today ? "today" : say(item.day, { weekday: "short", month: "short", day: "numeric" })}
                    </span>
                    <span className="block text-[0.92em] text-muted">{timesOf(item.event)}</span>
                  </button>
                </li>
              ))}
            </ul>
            <p className="m-0 mt-4 hidden border-t border-line pt-3 text-[0.9em] text-muted lg:block">
              Keys: arrows move, T today, W M Y L change the view, N adds, F full screen.
            </p>
          </aside>
        )}
      </div>

      <EventDialog
        // Fresh fields for each thing opened.
        key={draft ? `${draft.event?.id ?? "new"}${draft.day}${draft.startMinute ?? ""}` : "closed"}
        draft={draft}
        masters={masters}
        onClose={() => setDraft(null)}
        onDone={done}
      />
    </div>
  );
}

function NavButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className={buttonClass("outline", "sm", "w-11 px-0")}>
      {children}
    </button>
  );
}
