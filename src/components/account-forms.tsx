"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";

import { keepPlan } from "@/actions/billing";
import {
  deleteAccount,
  updateNotificationSettings,
  updateProfile,
  type ActionResult,
} from "@/actions/member";
import { SetupDialog } from "@/components/setup-dialog";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";

/** Runs an action, shows what it said, and refreshes the page behind it. */
function useAction() {
  const router = useRouter();
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, startTransition] = useTransition();
  const run = (action: () => Promise<ActionResult>) =>
    startTransition(async () => {
      setResult(null);
      try {
        setResult(await action());
        router.refresh();
      } catch (error) {
        unstable_rethrow(error);
        setResult({ ok: false, message: "That didn’t work. Please try again." });
      }
    });
  return { run, pending, result };
}

function Outcome({ result }: { result: ActionResult | null }) {
  if (!result?.message) return null;
  return (
    <>
      <p
        role={result.ok ? "status" : "alert"}
        className={`m-0 mt-4 font-semibold ${result.ok ? "text-success" : "text-warn"}`}
      >
        {result.message}
      </p>
      <SetupDialog notice={result.setup} />
    </>
  );
}

export function ProfileForm({ name, age }: { name: string | null; age: number | null }) {
  const { run, pending, result } = useAction();
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        run(() => updateProfile({ name: data.get("name"), age: data.get("age") }));
      }}
    >
      <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
        <Field label="Your name" htmlFor="name">
          <Input id="name" name="name" autoComplete="name" maxLength={80} defaultValue={name ?? ""} />
        </Field>
        <Field label="Your age" htmlFor="age">
          <Input id="age" name="age" type="number" min={18} max={120} defaultValue={age ?? ""} />
        </Field>
      </div>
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
