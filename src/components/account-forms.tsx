"use client";

import { useState } from "react";

import { keepPlan } from "@/actions/billing";
import {
  deleteAccount,
  updateNotificationSettings,
  updateProfile,
} from "@/actions/member";
import { Outcome, useAction } from "@/components/account/use-action";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";

export function ProfileForm({
  name,
  username,
  age,
  staff = false,
}: {
  name: string | null;
  username: string | null;
  age: number | null;
  staff?: boolean;
}) {
  const { run, pending, result, errorFor } = useAction();
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const data = new FormData(form);
        run(() => updateProfile(Object.fromEntries(data)), form);
      }}
    >
      <div className={staff ? "" : "grid gap-4 sm:grid-cols-[1fr_140px]"}>
        <Field label="Your name" htmlFor="name" error={errorFor("name")}>
          <Input id="name" name="name" autoComplete="name" maxLength={80} defaultValue={name ?? ""} />
        </Field>
        {staff ? null : (
          <Field label="Your age" htmlFor="age" error={errorFor("age")}>
            <Input id="age" name="age" type="number" min={18} max={120} defaultValue={age ?? ""} />
          </Field>
        )}
      </div>
      <Field
        label="Your username"
        htmlFor="username"
        className="mt-4"
        error={errorFor("username")}
        hint={`Optional. ${staff ? "Sign in with it instead of your email" : "Handy if you sign in with a password"}. Letters, numbers, dots and dashes.`}
      >
        <span className="relative block">
          <span aria-hidden className="absolute inset-y-0 left-4 flex items-center font-semibold text-muted">@</span>
          <Input
            // Shows the name as it was saved, in lower case.
            key={username}
            id="username"
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={30}
            defaultValue={username ?? ""}
            className="pl-10"
          />
        </span>
      </Field>
      <Button type="submit" className="mt-5" disabled={pending}>
        {pending ? "Saving…" : "Save my details"}
      </Button>
      <Outcome result={result} />
    </form>
  );
}

export function NotificationSettings({ inApp, email }: { inApp: boolean; email: boolean }) {
  const { run, pending, result } = useAction();
  const options = [
    {
      name: "notifyInApp",
      checked: inApp,
      label: "In EverGrace",
      hint: "The bell at the top of the page.",
    },
    {
      name: "notifyEmail",
      checked: email,
      label: "By email",
      hint: "For new videos you follow, and announcements.",
    },
  ];
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        run(() =>
          updateNotificationSettings({
            notifyInApp: data.has("notifyInApp"),
            notifyEmail: data.has("notifyEmail"),
          }),
        );
      }}
    >
      <div className="flex flex-col gap-4">
        {options.map((option) => (
          <label key={option.name} className="flex cursor-pointer items-start gap-3">
            <input
              type="checkbox"
              name={option.name}
              defaultChecked={option.checked}
              className="mt-0.5 h-6 w-6 flex-none accent-[var(--accent)]"
            />
            <span>
              <strong className="block">{option.label}</strong>
              <span className="text-muted">{option.hint}</span>
            </span>
          </label>
        ))}
      </div>
      <Button type="submit" className="mt-5" disabled={pending}>
        {pending ? "Saving…" : "Save my choices"}
      </Button>
      <Outcome result={result} />
    </form>
  );
}

export function KeepPlanButton({ label }: { label: string }) {
  const { run, pending, result } = useAction();
  return (
    <>
      <Button variant="outline" disabled={pending} onClick={() => run(keepPlan)}>
        {label}
      </Button>
      <Outcome result={result} />
    </>
  );
}

export function DeleteAccountForm({ email }: { email: string }) {
  const { run, pending, result } = useAction();
  const [typed, setTyped] = useState("");
  return (
    <details>
      <summary className="min-h-touch cursor-pointer py-2.5 font-bold text-accent-dark">
        Delete my account
      </summary>
      <p className="mt-2 text-muted">
        This removes your progress, health answers, saved videos and invoices for good. It can’t be
        undone, so you may want to download your information first.
      </p>
      <Field label={`Type ${email} to confirm`} htmlFor="confirm-email">
        <Input
          id="confirm-email"
          type="email"
          autoComplete="off"
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
        />
      </Field>
      <Button
        variant="dark"
        className="mt-4"
        disabled={pending || typed.trim().toLowerCase() !== email}
        onClick={() => run(() => deleteAccount(typed))}
      >
        {pending ? "Deleting…" : "Delete my account for good"}
      </Button>
      <Outcome result={result} />
    </details>
  );
}
