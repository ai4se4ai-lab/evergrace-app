"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useState, useTransition } from "react";

import { deleteScheduleEvent, saveScheduleEvent, skipScheduleDay } from "@/actions/admin-calendar";
import type { ActionOutcome } from "@/components/admin/action-message";
import { ConfirmButton } from "@/components/admin/confirm-button";
import { Button, TextLink } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { fromField, repeats, say, toField, WEEKDAYS, weekdayOf, type ScheduleEvent } from "@/lib/calendar";
import { EVENT_KIND_LABEL, EVENT_KINDS, type EventKind } from "@/lib/domain";
import { cn } from "@/lib/utils";

/** What is open: an existing event as it falls on one day, or a new one. */
export type Draft = { event?: ScheduleEvent; day: string; startMinute?: number };

const HOUR = 60;

export function EventDialog({
  draft,
  masters,
  onClose,
  onDone,
}: {
  draft: Draft | null;
  masters: { id: string; name: string }[];
  onClose: () => void;
  onDone: (outcome: ActionOutcome) => void;
}) {
  return (
    <Dialog.Root open={draft !== null} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="animate-fade fixed inset-0 z-[70] bg-[rgba(20,17,14,.55)]" />
        <Dialog.Content
          aria-describedby={undefined}
          className="animate-fadeup fixed inset-x-3 top-[4vh] z-[71] mx-auto max-h-[92vh] max-w-[640px] overflow-y-auto rounded-modal border-2 border-line bg-surface p-5 shadow-modal sm:p-7"
        >
          {draft ? <EventForm draft={draft} masters={masters} onDone={onDone} /> : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function EventForm({
  draft: { event, day, startMinute },
  masters,
  onDone,
}: {
  draft: Draft;
  masters: { id: string; name: string }[];
  onDone: (outcome: ActionOutcome) => void;
}) {
  const start = event?.startMinute ?? startMinute ?? 10 * HOUR;
  const [allDay, setAllDay] = useState(event ? event.startMinute === null : false);
  const [everyWeeks, setEveryWeeks] = useState(event?.everyWeeks ?? 0);
  const [firstDay, setFirstDay] = useState(event?.startsOn ?? day);
  const [weekdays, setWeekdays] = useState(event?.weekdays.length ? event.weekdays : [weekdayOf(event?.startsOn ?? day)]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const weekly = everyWeeks > 0;

  function submit(form: React.FormEvent<HTMLFormElement>) {
    form.preventDefault();
    const data = new FormData(form.currentTarget);
    const text = (name: string) => String(data.get(name) ?? "");
    setError(null);
    startTransition(async () => {
      const result = await saveScheduleEvent({
        id: event?.id,
        kind: text("kind") as EventKind,
        title: text("title"),
        notes: text("notes"),
        location: text("location"),
        masterId: text("masterId") || null,
        startsOn: firstDay,
        endsOn: allDay && !weekly ? text("endsOn") : firstDay,
        startMinute: allDay ? null : fromField(text("starts")),
        endMinute: allDay ? null : fromField(text("ends")),
        everyWeeks,
        weekdays: weekly ? weekdays : [],
        repeatUntil: weekly ? text("repeatUntil") || null : null,
      });
      if (result.ok) onDone(result);
      else setError(result.message ?? "That didn’t save. Please try again.");
    });
  }

  return (
    <form onSubmit={submit}>
      <Dialog.Title className="m-0 text-[1.5em]">{event ? "Change the schedule" : "Schedule a class or event"}</Dialog.Title>
      {event && event.everyWeeks > 0 ? (
        <p className="m-0 mt-1 text-muted">{repeats(event)}. Changes apply to every date.</p>
      ) : null}
      {event ? (
        <p className="m-0 mt-2">
          <TextLink href={`/admin/calendar/${event.id}`}>
            {event.people === 0 ? "Add people to it" : `See who’s in it (${event.people})`}
          </TextLink>
        </p>
      ) : null}

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <Field label="Title" htmlFor="event-title" className="sm:col-span-2">
          <Input id="event-title" name="title" required maxLength={120} defaultValue={event?.title} placeholder="Seated tai chi" />
        </Field>
        <Field label="Type" htmlFor="event-kind">
          <Select id="event-kind" name="kind" defaultValue={event?.kind ?? "CLASS"}>
            {EVENT_KINDS.map((kind) => <option key={kind} value={kind}>{EVENT_KIND_LABEL[kind]}</option>)}
          </Select>
        </Field>
        <Field label="Instructor" htmlFor="event-master">
          <Select id="event-master" name="masterId" defaultValue={event?.masterId ?? ""}>
            <option value="">Nobody in particular</option>
            {masters.map((master) => <option key={master.id} value={master.id}>{master.name}</option>)}
          </Select>
        </Field>

        <Field label={weekly || allDay ? "First day" : "Day"} htmlFor="event-day">
          <Input id="event-day" type="date" required value={firstDay} onChange={(change) => {
            const next = change.target.value;
            // Keep the repeat on the day it starts, unless other days were chosen.
            if (next && firstDay && weekdays.length === 1 && weekdays[0] === weekdayOf(firstDay)) setWeekdays([weekdayOf(next)]);
            setFirstDay(next);
          }} />
        </Field>
        {allDay && !weekly ? (
          <Field label="Last day" htmlFor="event-last">
            <Input id="event-last" name="endsOn" type="date" required min={firstDay} defaultValue={event?.endsOn ?? day} />
          </Field>
        ) : <span className="hidden sm:block" />}
        <label className="flex min-h-touch items-center gap-3 font-semibold sm:col-span-2">
          <input type="checkbox" checked={allDay} onChange={(change) => setAllDay(change.target.checked)} className="h-6 w-6 accent-[var(--accent)]" />
          All day
        </label>
        {allDay ? null : (
          <>
            <Field label="Starts" htmlFor="event-starts">
              <Input id="event-starts" name="starts" type="time" required defaultValue={toField(start)} />
            </Field>
            <Field label="Ends" htmlFor="event-ends">
              <Input id="event-ends" name="ends" type="time" required defaultValue={toField(event?.endMinute ?? Math.min(start + HOUR, 24 * HOUR - 1))} />
            </Field>
          </>
        )}

        <Field label="Repeats" htmlFor="event-repeats">
          <Select id="event-repeats" value={everyWeeks} onChange={(change) => setEveryWeeks(Number(change.target.value))}>
            <option value={0}>Happens once</option>
            <option value={1}>Every week</option>
            <option value={2}>Every 2 weeks</option>
            <option value={3}>Every 3 weeks</option>
            <option value={4}>Every 4 weeks</option>
          </Select>
        </Field>
        {weekly ? (
          <>
            <Field label="Until (optional)" htmlFor="event-until">
              <Input id="event-until" name="repeatUntil" type="date" min={firstDay} defaultValue={event?.repeatUntil ?? ""} />
            </Field>
            <fieldset className="m-0 border-0 p-0 sm:col-span-2">
              <legend className="mb-2 font-semibold">On</legend>
              <div className="flex flex-wrap gap-2">
                {WEEKDAYS.map((name, index) => {
                  const on = weekdays.includes(index);
                  return (
                    <button
                      key={name}
                      type="button"
                      aria-pressed={on}
                      aria-label={name}
                      onClick={() => setWeekdays(on ? weekdays.filter((item) => item !== index) : [...weekdays, index])}
                      className={cn(
                        "min-h-touch min-w-[56px] rounded-control border-2 px-3 font-bold transition-colors",
                        on ? "border-accent bg-accent text-onaccent" : "border-line text-muted hover:bg-accent-soft",
                      )}
                    >
                      {name.slice(0, 3)}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          </>
        ) : null}

        <Field label="Where (optional)" htmlFor="event-location" className="sm:col-span-2">
          <Input id="event-location" name="location" maxLength={120} defaultValue={event?.location} placeholder="Main studio, or online" />
        </Field>
        <Field label="Notes for staff (optional)" htmlFor="event-notes" className="sm:col-span-2">
          <Textarea id="event-notes" name="notes" maxLength={1000} defaultValue={event?.notes} />
        </Field>
      </div>

      {error ? <p role="alert" className="m-0 mt-4 font-semibold text-warn">{error}</p> : null}

      <div className="mt-6 flex flex-wrap items-center justify-end gap-3 border-t border-line pt-5">
        {event ? (
          <div className="mr-auto flex flex-wrap gap-2">
            <ConfirmButton
              label="Delete"
              title={`Delete “${event.title}”?`}
              description={event.everyWeeks > 0 ? "Every date goes, past ones too, and the list of people in it. To call off a single day, use the other button." : "It disappears from the calendar for all staff, with the list of people in it."}
              onConfirm={async () => {
                const result = await deleteScheduleEvent(event.id);
                if (result.ok) onDone(result);
                return result;
              }}
            />
            {event.everyWeeks > 0 ? (
              <ConfirmButton
                label="Call off this day"
                title={`Call off ${say(day, { weekday: "long", month: "long", day: "numeric" })}?`}
                description="Only this date is removed. The others stay."
                confirmLabel="Call it off"
                onConfirm={async () => {
                  const result = await skipScheduleDay(event.id, day);
                  if (result.ok) onDone(result);
                  return result;
                }}
              />
            ) : null}
          </div>
        ) : null}
        <Dialog.Close asChild><Button variant="outline">Cancel</Button></Dialog.Close>
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save"}</Button>
      </div>
    </form>
  );
}
