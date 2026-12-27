"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import {
  cancelEmailChange,
  changeEmail,
  changePassword,
  endSessions,
  removePassword,
  resendEmailChange,
} from "@/actions/account";
import { EmailSteps } from "@/components/account/email-steps";
import { Outcome, useAction } from "@/components/account/use-action";
import { CheckIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { PasswordInput } from "@/components/ui/password-input";
import type { Security } from "@/lib/account";
import { cn } from "@/lib/utils";

/** The address, and changing it: enter it, open the emailed link, confirm. */
export function EmailPanel({ email, pendingEmail, asksPassword }: Security) {
  const router = useRouter();
  const { run, pending, result, setResult, errorFor } = useAction();
  const [editing, setEditing] = useState(false);

  // The link is often opened in another tab, so look again on coming back here.
  useEffect(() => {
    if (!pendingEmail) return undefined;
    const look = () => document.visibilityState === "visible" && router.refresh();
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, [pendingEmail, router]);

  if (pendingEmail) {
    return (
      <>
        <p className="m-0">You sign in as <strong className="break-words">{email}</strong>.</p>
        <div className="mt-4 rounded-card border-2 border-[var(--notice-line)] bg-[var(--notice-bg)] p-4 text-[var(--notice-fg)]">
          <p className="m-0">
            <strong>Waiting for you to confirm <span className="break-words">{pendingEmail}</span>.</strong>{" "}
            Open the link we sent there. It works for 24 hours, and your old address stays in use until then.
          </p>
        </div>
        <div className="mt-5"><EmailSteps at={1} /></div>
        <div className="mt-5 flex flex-wrap gap-3">
          <Button variant="outline" size="sm" disabled={pending} onClick={() => run(resendEmailChange)}>Send the link again</Button>
          <Button variant="outline" size="sm" disabled={pending} onClick={() => run(cancelEmailChange)}>Keep my old address</Button>
        </div>
        <Outcome result={result} />
      </>
    );
  }

  if (!editing) {
    return (
      <>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="m-0 min-w-0">
            <strong className="block break-words text-[1.1em]">{email}</strong>
            <span className="flex items-center gap-1.5 text-success"><CheckIcon size={16} /> Confirmed</span>
          </p>
          <Button variant="outline" size="sm" onClick={() => { setResult(null); setEditing(true); }}>Change my email</Button>
        </div>
        <Outcome result={result} />
      </>
    );
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const data = new FormData(form);
        run(() => changeEmail({ email: data.get("email"), password: data.get("password") ?? "" }), form, () => setEditing(false));
      }}
    >
      <EmailSteps at={0} />
      <Field label="Your new email address" htmlFor="new-email" className="mt-5" error={errorFor("email")}
        hint={`For now you keep signing in as ${email}.`}>
        <Input id="new-email" name="email" type="email" required autoComplete="email" maxLength={254} autoFocus />
      </Field>
      {asksPassword ? (
        <Field label="Your current password" htmlFor="email-password" className="mt-4" error={errorFor("password")}>
          <PasswordInput id="email-password" name="password" required autoComplete="current-password" />
        </Field>
      ) : null}
      <div className="mt-5 flex flex-wrap gap-3">
        <Button type="submit" disabled={pending}>{pending ? "Sending…" : "Send the confirmation"}</Button>
        <Button variant="outline" disabled={pending} onClick={() => { setResult(null); setEditing(false); }}>Cancel</Button>
      </div>
      <Outcome result={result} />
    </form>
  );
}

function Rule({ met, children }: { met: boolean; children: React.ReactNode }) {
  return (
    <li className={cn("flex items-center gap-2", met ? "font-semibold text-success" : "text-muted")}>
      {met ? <CheckIcon size={16} className="flex-none" /> : <span aria-hidden className="mx-1 h-2 w-2 flex-none rounded-full border-2 border-current" />}
      <span>{children}{met ? <span className="sr-only"> (done)</span> : null}</span>
    </li>
  );
}

export function PasswordPanel({ email, role, hasPassword, passwordChanged, asksPassword }: Security) {
  const { run, pending, result, setResult, errorFor } = useAction();
  const [editing, setEditing] = useState<"set" | "remove" | null>(null);
  const [typed, setTyped] = useState({ password: "", confirm: "" });
  const member = role === "MEMBER";

  function edit(next: typeof editing) {
    setResult(null);
    setTyped({ password: "", confirm: "" });
    setEditing(next);
  }

  if (!editing) {
    return (
      <>
        <p className="m-0">
          {hasPassword
            ? `You have a password${passwordChanged ? `, last changed on ${passwordChanged}` : ""}.`
            : "You don’t have a password, and you don’t need one: we email you a link each time you sign in."}
          {hasPassword && member ? " You can also sign in with an email link." : ""}
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Button variant="outline" size="sm" onClick={() => edit("set")}>{hasPassword ? "Change my password" : "Add a password"}</Button>
          {hasPassword && member ? (
            <Button variant="outline" size="sm" onClick={() => edit("remove")}>Remove my password</Button>
          ) : null}
        </div>
        <Outcome result={result} />
      </>
    );
  }

  const removing = editing === "remove";
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const data = Object.fromEntries(new FormData(form));
        run(() => (removing ? removePassword(data) : changePassword(data)), form, () => setEditing(null));
      }}
    >
      {/* So a password manager saves it under the right account. */}
      <input type="text" name="account" value={email} readOnly hidden autoComplete="username" />
      {removing ? <p className="m-0 mb-4">You will sign in with an email link instead.</p> : null}
      {asksPassword ? (
        <Field label="Your current password" htmlFor="current-password" className="mb-4" error={errorFor("current")}>
          <PasswordInput id="current-password" name="current" required autoFocus autoComplete="current-password" />
        </Field>
      ) : null}
      {removing ? null : (
        <>
          <Field label="New password" htmlFor="new-password" error={errorFor("password")}>
            <PasswordInput
              id="new-password"
              name="password"
              required
              autoFocus={!asksPassword}
              autoComplete="new-password"
              aria-describedby="password-rules"
              value={typed.password}
              onChange={(event) => setTyped({ ...typed, password: event.target.value })}
            />
          </Field>
          <Field label="Type it again" htmlFor="confirm-password" className="mt-4" error={errorFor("confirm")}>
            <PasswordInput
              id="confirm-password"
              name="confirm"
              required
              autoComplete="new-password"
              value={typed.confirm}
              onChange={(event) => setTyped({ ...typed, confirm: event.target.value })}
            />
          </Field>
          <ul id="password-rules" role="list" className="m-0 mt-3 flex list-none flex-col gap-1 p-0">
            <Rule met={typed.password.length >= 12}>At least 12 characters. A short sentence works well.</Rule>
            <Rule met={typed.password !== "" && typed.password === typed.confirm}>Both are the same</Rule>
          </ul>
        </>
      )}
      <div className="mt-5 flex flex-wrap gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : removing ? "Remove it" : "Save my password"}
        </Button>
        <Button variant="outline" disabled={pending} onClick={() => edit(null)}>Cancel</Button>
      </div>
      {asksPassword ? (
        <p className="m-0 mt-4 text-[0.95em] text-muted">
          Forgotten it?{" "}
          {member ? (
            "Sign out, then sign in with an email link. For 15 minutes after that we don’t ask for the old password."
          ) : (
            <Link href="/admin/forgot-password" className="font-bold text-accent-dark underline">Get a reset link by email</Link>
          )}
        </p>
      ) : null}
      <Outcome result={result} />
    </form>
  );
}

export function DevicesPanel({ devices }: Security) {
  const { run, pending, result } = useAction();
  return (
    <>
      <ul role="list" className="m-0 flex list-none flex-col p-0">
        {devices.map((device) => (
          <li key={device.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-3 first:pt-0">
            <span>
              <strong className="block">{device.name}</strong>
              <span className="text-muted">Signed in on {device.since}</span>
            </span>
            {device.current ? (
              <span className="rounded-full bg-success-soft px-3 py-1 font-semibold text-success">This device</span>
            ) : (
              <Button variant="outline" size="sm" disabled={pending} onClick={() => run(() => endSessions(device.id))}>
                Sign out<span className="sr-only"> {device.name}, signed in on {device.since}</span>
              </Button>
            )}
          </li>
        ))}
      </ul>
      {devices.length > 2 ? (
        <Button variant="outline" size="sm" className="mt-4" disabled={pending} onClick={() => run(() => endSessions())}>
          Sign out all other devices
        </Button>
      ) : null}
      <Outcome result={result} />
    </>
  );
}
