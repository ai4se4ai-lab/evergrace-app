"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";

import { cancelInvite, inviteStaff, removeStaff } from "@/actions/admin-people";
import { ActionMessage, type ActionOutcome } from "@/components/admin/action-message";
import { ConfirmButton } from "@/components/admin/confirm-button";
import { useDataRefresh } from "@/components/admin/use-data-refresh";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";

type Props = {
  selfId: string;
  staff: { id: string; name: string | null; email: string; username: string | null; avatar: string | null }[];
  invites: { id: string; email: string; expires: string }[];
};

export function StaffManager({ selfId, staff, invites }: Props) {
  const refresh = useDataRefresh();
  const form = useRef<HTMLFormElement | null>(null);
  const [outcome, setOutcome] = useState<ActionOutcome>(null);
  const [pending, startTransition] = useTransition();

  const done = (result: NonNullable<ActionOutcome>) => {
    setOutcome(result);
    refresh();
    return result;
  };

  return (
    <>
      <ActionMessage outcome={outcome} />
      <form
        ref={form}
        className="mb-7 flex flex-wrap items-end gap-3.5"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          startTransition(async () => {
            const result = done(
              await inviteStaff({ name: data.get("name"), email: data.get("email") }),
            );
            if (result.ok) form.current?.reset();
          });
        }}
      >
        <Field label="Name" htmlFor="name" className="min-w-[180px] flex-1">
          <Input id="name" name="name" required minLength={2} maxLength={80} autoComplete="off" />
        </Field>
        <Field label="Work email" htmlFor="email" className="min-w-[220px] flex-1">
          <Input id="email" name="email" type="email" required autoComplete="off" />
        </Field>
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "Sending…" : "Send invitation"}
        </Button>
      </form>

      <h3 className="m-0 mb-3 text-[1.2em]">Staff accounts</h3>
      <ul role="list" className="m-0 flex list-none flex-col gap-3 p-0">
        {staff.map((person) => (
          <Row
            key={person.id}
            title={person.name ?? person.email}
            detail={person.username ? `@${person.username} · ${person.email}` : person.email}
            picture={<Avatar name={person.name ?? person.email} src={person.avatar} className="h-11 w-11" />}
          >
            {person.id === selfId ? (
              <Link href="/admin/account" className="font-bold text-accent-dark underline">Your account</Link>
            ) : (
              <ConfirmButton
                label="Remove"
                confirmLabel="Remove"
                title={`Remove ${person.name ?? person.email}?`}
                description="They are signed out and lose staff access straight away."
                onConfirm={async () => done(await removeStaff(person.id))}
              />
            )}
          </Row>
        ))}
      </ul>

      {invites.length > 0 ? (
        <>
          <h3 className="m-0 mb-3 mt-7 text-[1.2em]">Open invitations</h3>
          <ul role="list" className="m-0 flex list-none flex-col gap-3 p-0">
            {invites.map((invite) => (
              <Row key={invite.id} title={invite.email} detail={`Expires ${invite.expires}`}>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pending}
                  onClick={() =>
                    startTransition(async () => {
                      done(await cancelInvite(invite.id));
                    })
                  }
                >
                  Cancel invitation
                </Button>
              </Row>
            ))}
          </ul>
        </>
      ) : null}
    </>
  );
}

function Row({
  title,
  detail,
  picture,
  children,
}: {
  title: string;
  detail: string;
  picture?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-center gap-4 rounded-card border-2 border-line bg-bg px-5 py-4">
      {picture}
      <span className="min-w-[200px] flex-1">
        <strong className="block text-[1.1em]">{title}</strong>
        <span className="text-muted">{detail}</span>
      </span>
      {children}
    </li>
  );
}
