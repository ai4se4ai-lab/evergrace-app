"use client";

import { useEffect, useRef, useState, useTransition } from "react";

import { announcementReach, sendAnnouncement, type Reach } from "@/actions/admin-people";
import { ActionMessage, type ActionOutcome } from "@/components/admin/action-message";
import { useDataRefresh } from "@/components/admin/use-data-refresh";
import { Button, TextLink } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { PLAN_LABEL, PLANS } from "@/lib/domain";

type Option = { id: string; name: string };

const split = (choice: string) => {
  const [audience, audienceValue] = choice.split(":");
  return { audience, audienceValue };
};

export function AnnouncementForm({
  categories,
  classes,
  initial,
}: {
  categories: Option[];
  classes: (Option & { people: number })[];
  /** Empty when the class asked for is gone: staff then have to choose. */
  initial: string;
}) {
  const refresh = useDataRefresh();
  const form = useRef<HTMLFormElement | null>(null);
  const [chosen, setChoice] = useState(initial);
  const [outcome, setOutcome] = useState<ActionOutcome>(null);
  const [pending, startTransition] = useTransition();
  // A class can be deleted while this is open. Nothing is chosen then, and the text stays.
  const [kind, id] = chosen.split(":");
  const choice = kind === "CLASS" && !classes.some((item) => item.id === id) ? "" : chosen;

  return (
    <form
      ref={form}
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(async () => {
          const result = await sendAnnouncement({ title: data.get("title"), body: data.get("body"), ...split(choice) });
          setOutcome(result);
          if (result.ok) form.current?.reset();
          refresh();
        });
      }}
    >
      {choice === "" ? (
        <p role="note" className="m-0 mb-4 rounded-control border-2 border-[var(--notice-line)] bg-[var(--notice-bg)] px-4 py-3 font-semibold text-[var(--notice-fg)]">
          That class is no longer on the calendar. Choose who should get this.
        </p>
      ) : null}
      <Field label="Title" htmlFor="title">
        <Input id="title" name="title" required minLength={3} maxLength={120} />
      </Field>
      <Field label="Message" htmlFor="body" className="mt-4">
        <Textarea id="body" name="body" required minLength={3} maxLength={1000} rows={4} />
      </Field>
      <Field label="Who gets it" htmlFor="audience" className="mt-4">
        <Select id="audience" required value={choice} onChange={(event) => setChoice(event.target.value)}>
          {choice === "" ? <option value="" disabled>Choose…</option> : null}
          <option value="ALL">All members</option>
          {classes.length > 0 ? (
            <optgroup label="People in a class or event">
              {classes.map((item) => (
                <option key={item.id} value={`CLASS:${item.id}`}>
                  {item.name}: {item.people === 1 ? "1 person" : `${item.people} people`}
                </option>
              ))}
            </optgroup>
          ) : null}
          <optgroup label="A plan">
            {PLANS.map((plan) => (
              <option key={plan} value={`PLAN:${plan}`}>
                Everyone on the {PLAN_LABEL[plan]} plan
              </option>
            ))}
          </optgroup>
          {categories.length > 0 ? (
            <optgroup label="A focus area">
              {categories.map((category) => (
                <option key={category.id} value={`CATEGORY:${category.id}`}>
                  Followers of {category.name}
                </option>
              ))}
            </optgroup>
          ) : null}
        </Select>
      </Field>
      {choice ? <HowItArrives key={choice} choice={choice} /> : null}
      {/* Beside the button, so the result is in view on a small screen too. */}
      <div className="mt-4 empty:hidden [&>*]:mb-0">
        <ActionMessage outcome={outcome} />
      </div>
      <Button type="submit" className="mt-5" disabled={pending}>
        {pending ? "Sending…" : "Send announcement"}
      </Button>
    </form>
  );
}

/** Counts for the chosen audience. Remounted for each choice, so an old answer never shows. */
function HowItArrives({ choice }: { choice: string }) {
  const [reach, setReach] = useState<Reach | null | "failed">(null);

  useEffect(() => {
    let current = true;
    announcementReach(split(choice)).then(
      (answer) => current && setReach(answer ?? "failed"),
      () => current && setReach("failed"),
    );
    return () => {
      current = false;
    };
  }, [choice]);

  if (reach === "failed") return null;
  const { audience, audienceValue } = split(choice);
  return (
    <div aria-live="polite" className="mt-4 min-h-[132px] rounded-control bg-accent-soft px-4 py-3">
      {reach === null ? (
        <p className="m-0">Counting…</p>
      ) : reach.people === 0 ? (
        <p className="m-0">
          Nobody would get this.{" "}
          {audience === "CLASS" ? <TextLink href={`/admin/calendar/${audienceValue}`}>Add people to the class</TextLink> : null}
        </p>
      ) : (
        <>
          <p className="m-0 font-bold">How it reaches {reach.people === 1 ? "1 member" : `${reach.people} members`}</p>
          <ul className="m-0 mt-1 list-disc pl-5">
            <li>{reach.inApp} in their EverGrace notifications</li>
            <li>
              {reach.emailReady ? (
                <>{reach.email} by email</>
              ) : (
                <>None by email: <TextLink href="/admin/settings">email isn’t set up</TextLink></>
              )}
            </li>
            {reach.neither > 0 ? <li>{reach.neither} not at all, because they turned both off</li> : null}
          </ul>
        </>
      )}
    </div>
  );
}
