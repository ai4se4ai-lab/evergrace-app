"use client";

import { confirmEmail, keepEmail } from "@/actions/account";
import { Outcome, useAction } from "@/components/account/use-action";
import { Button } from "@/components/ui/button";

/** Pressed by a person: mail scanners open every link they see. */
export function ConfirmEmailButton({ token }: { token: string }) {
  const { run, pending, result } = useAction();
  return (
    <>
      <Button size="lg" className="w-full" disabled={pending} onClick={() => run(() => confirmEmail(token))}>
        {pending ? "Confirming…" : "Confirm my new address"}
      </Button>
      <Outcome result={result} />
    </>
  );
}

export function KeepEmailButton({ token }: { token: string }) {
  const { run, pending, result } = useAction();
  return (
    <>
      <Button size="lg" className="w-full" disabled={pending} onClick={() => run(() => keepEmail(token))}>
        {pending ? "One moment…" : "Keep this address, and sign out every device"}
      </Button>
      <Outcome result={result} />
    </>
  );
}
