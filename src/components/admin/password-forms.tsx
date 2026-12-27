"use client";

import Link from "next/link";
import { useActionState } from "react";

import { requestPasswordReset, setStaffPassword } from "@/actions/auth";
import { SetupDialog } from "@/components/setup-dialog";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { PasswordInput } from "@/components/ui/password-input";
import { keepFields } from "@/lib/keep-fields";

export function ForgotPasswordForm() {
  const [state, action, pending] = useActionState(requestPasswordReset, null);
  if (state?.ok) {
    return (
      <div role="status">
        <p className="m-0">{state.message}</p>
        {state.devUrl ? (
          <Link href={state.devUrl} className="font-bold text-accent-dark underline">
            Open the link (local mode)
          </Link>
        ) : null}
        <SetupDialog notice={state.setup} />
      </div>
    );
  }
  return (
    <form action={action} onSubmit={keepFields(action)}>
      <Field label="Work email" htmlFor="email" error={state?.fieldErrors?.email ?? state?.message}>
        <Input id="email" name="email" type="email" required autoComplete="username" />
      </Field>
      <Button type="submit" variant="dark" size="lg" className="mt-5 w-full" disabled={pending}>
        {pending ? "Sending…" : "Send a reset link"}
      </Button>
      <SetupDialog notice={state?.setup} />
    </form>
  );
}

export function SetPasswordForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(setStaffPassword, null);
  return (
    <form action={action} onSubmit={keepFields(action)}>
      <input type="hidden" name="token" value={token} />
      <Field
        label="New password"
        htmlFor="password"
        hint="At least 12 characters. A short sentence works well."
        error={state?.fieldErrors?.password}
      >
        <PasswordInput id="password" name="password" required autoComplete="new-password" />
      </Field>
      <Field
        label="Type it again"
        htmlFor="confirm"
        className="mt-4"
        error={state?.fieldErrors?.confirm}
      >
        <PasswordInput id="confirm" name="confirm" required autoComplete="new-password" />
      </Field>
      {state?.message ? (
        <p role="alert" className="mt-4 font-semibold text-warn">
          {state.message}
        </p>
      ) : null}
      <Button type="submit" variant="dark" size="lg" className="mt-5 w-full" disabled={pending}>
        {pending ? "Saving…" : "Save and sign in"}
      </Button>
    </form>
  );
}
