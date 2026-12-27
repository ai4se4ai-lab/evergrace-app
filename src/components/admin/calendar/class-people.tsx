"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";

import { findPeopleForClass, setClassMember, type Person } from "@/actions/admin-calendar";
import { ActionMessage, type ActionOutcome } from "@/components/admin/action-message";
import { useDataRefresh } from "@/components/admin/use-data-refresh";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/field";

type Row = Person & { avatar: string | null; suspended: boolean; notifyInApp: boolean; notifyEmail: boolean };

function howReached(person: Row): string {
  if (person.suspended) return "Suspended, gets no announcements";
  if (person.notifyInApp && person.notifyEmail) return "Notifications and email";
  if (person.notifyInApp) return "Notifications only";
  return person.notifyEmail ? "Email only" : "Has turned announcements off";
}

export function ClassPeople({ eventId, people }: { eventId: string; people: Row[] }) {
  const refresh = useDataRefresh();
  const [search, setSearch] = useState("");
  const [found, setFound] = useState<{ search: string; people: Person[] } | null>(null);
  const [outcome, setOutcome] = useState<ActionOutcome>(null);
  const [pending, startTransition] = useTransition();
  const wanted = search.trim();
  const box = useRef<HTMLInputElement>(null);
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (wanted.length < 2) return;
    let current = true;
    const timer = setTimeout(async () => {
      const matches = await findPeopleForClass(eventId, wanted).catch(() => null);
      if (!current) return;
      if (matches) setFound({ search: wanted, people: matches });
      else setOutcome({ ok: false, message: "The search didn’t work. Please try again." });
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
    // `people` changes once someone is added, and they should leave the matches.
  }, [eventId, wanted, people]);

  function change(person: Person, member: boolean) {
    // The button pressed is about to go, and would take the keyboard's place with it.
    (member ? box : title).current?.focus();
    startTransition(async () => {
      setOutcome(await setClassMember(eventId, person.id, member));
      refresh();
    });
  }

  const listed = new Set(people.map((person) => person.id));
  const matches = wanted.length >= 2 ? found?.people.filter((person) => !listed.has(person.id)) : undefined;

  return (
    <>
      <ActionMessage outcome={outcome} />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card>
          <h3 ref={title} tabIndex={-1} className="m-0 mb-4 text-[1.4em]">People in it ({people.length})</h3>
          {people.length === 0 ? (
            <p className="m-0 text-muted">Nobody yet. Add people so you can write to them together.</p>
          ) : (
            <ul role="list" className="m-0 flex list-none flex-col p-0">
              {people.map((person) => (
                <li key={person.id} className="flex flex-wrap items-center gap-3 border-b border-line py-3">
                  <Avatar name={person.name} src={person.avatar} className="h-11 w-11" />
                  <span className="min-w-[160px] flex-1">
                    <Link href={`/admin/users/${person.id}`} className="break-words font-bold text-accent-dark hover:underline">
                      {person.name}
                    </Link>
                    <span className="block text-[0.95em] text-muted">{howReached(person)}</span>
                  </span>
                  <Button variant="outline" size="sm" disabled={pending} aria-label={`Remove ${person.name}`} onClick={() => change(person, false)}>
                    Remove
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <h3 className="m-0 mb-4 text-[1.4em]">Add people</h3>
          <Field label="Find a member" htmlFor="find-member">
            <Input
              ref={box}
              id="find-member"
              type="search"
              autoComplete="off"
              placeholder="Name, username or email"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </Field>
          {matches && found?.search === wanted && matches.length === 0 ? (
            <p role="status" className="m-0 mt-4 text-muted">No other member matches “{wanted}”.</p>
          ) : null}
          {matches && matches.length > 0 ? (
            <ul role="list" aria-label="Matching members" className="m-0 mt-3 flex list-none flex-col p-0">
              {matches.map((person) => (
                <li key={person.id} className="flex flex-wrap items-center gap-3 border-b border-line py-3">
                  <span className="min-w-[160px] flex-1">
                    <strong className="block break-words">{person.name}</strong>
                    <span className="block break-all text-[0.95em] text-muted">{person.email}</span>
                  </span>
                  <Button size="sm" disabled={pending} aria-label={`Add ${person.name}`} onClick={() => change(person, true)}>
                    Add
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
        </Card>
      </div>
    </>
  );
}
