"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import type { SetupNotice } from "@/lib/setup";

/**
 * Says that a feature needs settings this site doesn't have. Opens for each new
 * notice object, so asking again shows it again.
 */
export function SetupDialog({ notice }: { notice: SetupNotice | null | undefined }) {
  const [closed, setClosed] = useState<SetupNotice | null>(null);
  if (!notice) return null;

  return (
    <Dialog.Root
      open={notice !== closed}
      onOpenChange={(open) => (open ? undefined : setClosed(notice))}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[95] bg-[rgba(20,17,14,.55)]" />
        <Dialog.Content
          role="alertdialog"
          className="animate-fadeup fixed left-1/2 top-1/2 z-[96] max-h-[90vh] w-[520px] max-w-[calc(100vw-32px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[20px] border-2 border-[var(--setup-line)] bg-[var(--setup-bg)] p-8 text-[var(--setup-fg)]"
        >
          <Dialog.Title className="m-0 mb-3 text-[1.6em] leading-tight">{notice.title}</Dialog.Title>
          <Dialog.Description className="m-0 text-[1.1em]">{notice.message}</Dialog.Description>

          {notice.settings?.length ? (
            <div className="mt-5">
              <p className="m-0 mb-2 font-semibold">Fill in or correct these under Settings, or in the server’s .env file:</p>
              <ul className="m-0 grid gap-1 pl-6">
                {notice.settings.map((name) => (
                  <li key={name}>
                    <code className="break-all">{name}</code>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="mt-7 flex justify-end">
            <Dialog.Close asChild>
              <Button size="md">OK</Button>
            </Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
