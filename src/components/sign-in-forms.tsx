"use client";

import * as Tabs from "@radix-ui/react-tabs";
import { useActionState } from "react";

import { passwordSignIn } from "@/actions/auth";
import { MagicLinkForm } from "@/components/magic-link-form";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { PasswordInput } from "@/components/ui/password-input";
import { keepFields } from "@/lib/keep-fields";

const tab =
  "min-h-touch flex-1 rounded-control px-3 py-2 font-bold text-muted transition-colors hover:text-fg data-[state=active]:bg-surface data-[state=active]:text-accent-dark data-[state=active]:shadow-card";

/** The emailed link works for everyone; a password only for those who added one. */
export function SignInForms({ next }: { next?: string }) {
  return (
    <Tabs.Root defaultValue="link">
      <Tabs.List aria-label="How to sign in" className="mb-6 flex gap-1 rounded-card border-2 border-line bg-bg p-1">
        <Tabs.Trigger value="link" className={tab}>Email link</Tabs.Trigger>
        <Tabs.Trigger value="password" className={tab}>Password</Tabs.Trigger>
      </Tabs.List>
      <Tabs.Content value="link"><MagicLinkForm next={next} /></Tabs.Content>
      <Tabs.Content value="password"><PasswordForm next={next} /></Tabs.Content>
    </Tabs.Root>
  );
}

function PasswordForm({ next }: { next?: string }) {
  const [state, action, pending] = useActionState(passwordSignIn, null);
  return (
    <form action={action} onSubmit={keepFields(action)} className="text-left">
      {next ? <input type="hidden" name="next" value={next} /> : null}
      <Field label="Your email or username" htmlFor="login" error={state?.fieldErrors?.email}>
        <Input id="login" name="email" required autoComplete="username" autoCapitalize="none" spellCheck={false} className="text-[1.15em]" />
      </Field>
      <Field label="Your password" htmlFor="password" className="mt-4" error={state?.fieldErrors?.password}>
        <PasswordInput id="password" name="password" required autoComplete="current-password" />
      </Field>
      {state?.message ? <p className="mt-3 font-semibold text-warn" role="alert">{state.message}</p> : null}
      <Button type="submit" size="hero" className="mt-4 w-full" disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </Button>
      <p className="m-0 mt-3 text-muted">No password, or forgotten it? Use an email link instead.</p>
    </form>
  );
}
