"use client";

import { unstable_rethrow, useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import type { AccountResult } from "@/actions/account";
import { SetupDialog } from "@/components/setup-dialog";

/**
 * Runs an action, shows what it said, and refreshes the page behind it. When the
 * answer is about one field, that field gets the message and the focus.
 */
export function useAction() {
  const router = useRouter();
  const [result, setResult] = useState<AccountResult | null>(null);
  const [pending, startTransition] = useTransition();

  const run = (action: () => Promise<AccountResult>, form?: HTMLFormElement, onDone?: () => void) =>
    startTransition(async () => {
      setResult(null);
      try {
        const answer = await action();
        setResult(answer);
        if (answer.ok) onDone?.();
        else if (answer.field) (form?.elements.namedItem(answer.field) as HTMLElement | null)?.focus();
        router.refresh();
      } catch (error) {
        unstable_rethrow(error);
        setResult({ ok: false, message: "That didn’t work. Please try again." });
      }
    });

  const errorFor = (field: string) => (result?.field === field ? result.message : undefined);
  return { run, pending, result, setResult, errorFor };
}

/** What an action said, unless a field is already saying it. */
export function Outcome({ result }: { result: AccountResult | null }) {
  if (!result?.message) return null;
  return (
    <>
      {result.field ? null : (
        <p
          role={result.ok ? "status" : "alert"}
          className={`m-0 mt-4 font-semibold ${result.ok ? "text-success" : "text-warn"}`}
        >
          {result.message}
        </p>
      )}
      {result.devUrl ? (
        <a href={result.devUrl} className="mt-2 inline-block font-bold text-accent-dark underline">
          Open the link (local mode)
        </a>
      ) : null}
      <SetupDialog notice={result.setup} />
    </>
  );
}
