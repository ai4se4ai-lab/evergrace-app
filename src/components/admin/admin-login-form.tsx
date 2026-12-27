"use client";

import { useActionState } from "react";

import { adminSignIn, type FormState } from "@/actions/auth";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { PasswordInput } from "@/components/ui/password-input";
import { keepFields } from "@/lib/keep-fields";

export function AdminLoginForm({ next }: { next?: string }) {
  const [state, formAction, pending] = useActionState<FormState | null, FormData>(
    adminSignIn,
    null,
  );

  return (
    <form action={formAction} onSubmit={keepFields(formAction)}>
      {next ? <input type="hidden" name="next" value={next} /> : null}
      <Field label="Work email or username" htmlFor="email" error={state?.fieldErrors?.email}>
        <Input
          id="email"
          name="email"
          required
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="admin@evergrace.example"
        />
      </Field>

      <Field
        label="Password"
        htmlFor="password"
        error={state?.fieldErrors?.password}
        className="mt-4"
      >
        <PasswordInput
          id="password"
          name="password"
          required
          autoComplete="current-password"
          placeholder="••••••••"
        />
      </Field>

      {state?.message ? (
        <p className="mt-4 font-semibold text-warn" role="alert">
          {state.message}
        </p>
      ) : null}

      <Button type="submit" variant="dark" size="lg" className="mt-5 w-full" disabled={pending}>
        {pending ? "Signing in…" : "Sign in to admin"}
      </Button>
    </form>
  );
}
