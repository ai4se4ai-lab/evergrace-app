"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { chooseAvatar } from "@/actions/account";
import { PhotoCropper } from "@/components/account/photo-cropper";
import { UploadIcon } from "@/components/icons";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { AVATARS } from "@/lib/avatars";
import { cn } from "@/lib/utils";

const FAILED = "That didn’t work. Please try again.";

/** Change a profile picture: a photo, one of our drawings, or initials. */
export function PictureDialog({ name, avatar }: { name: string; avatar: string | null }) {
  const router = useRouter();
  const file = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [photo, setPhoto] = useState<ImageBitmap | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  function show(next: boolean) {
    setOpen(next);
    setPhoto(null);
    setError(undefined);
  }

  /** Closes when it worked, and says why when it didn’t. */
  async function save(work: () => Promise<{ ok: boolean; message?: string }>) {
    setBusy(true);
    setError(undefined);
    try {
      const result = await work();
      if (!result.ok) return setError(result.message ?? FAILED);
      show(false);
      router.refresh();
    } catch {
      setError(FAILED);
    } finally {
      setBusy(false);
    }
  }

  async function openPhoto(chosen: File | undefined) {
    if (!chosen) return;
    setError(undefined);
    try {
      setPhoto(await createImageBitmap(chosen, { imageOrientation: "from-image" }));
    } catch {
      setError("This browser can’t open that file. Please choose a JPEG, PNG or WebP photo.");
    }
  }

  const upload = (blob: Blob) =>
    save(async () => {
      const response = await fetch("/api/account/avatar", { method: "PUT", body: blob });
      if (response.ok) return { ok: true };
      const answer = (await response.json().catch(() => ({}))) as { error?: string };
      return { ok: false, message: answer.error };
    });

  return (
    <Dialog.Root open={open} onOpenChange={show}>
      <Dialog.Trigger className="group relative flex-none rounded-full">
        <Avatar name={name} src={avatar} className="h-28 w-28 border-4 border-surface text-[2.4em] shadow-card" />
        <span className="absolute -bottom-1 left-1/2 flex min-h-[34px] -translate-x-1/2 items-center rounded-full border-2 border-line bg-surface px-3 text-[0.9em] font-bold text-accent-dark group-hover:bg-accent-soft">
          Change<span className="sr-only"> your picture</span>
        </span>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="animate-fade fixed inset-0 z-[70] bg-black/45" />
        <Dialog.Content className="animate-fadeup fixed inset-x-3 top-[5vh] z-[70] mx-auto max-h-[90vh] max-w-[560px] overflow-y-auto rounded-modal border-2 border-line bg-surface p-5 shadow-modal sm:p-8">
          <Dialog.Title className="m-0 text-[1.6em] leading-tight">Your picture</Dialog.Title>
          <Dialog.Description className="m-0 mb-5 mt-1 text-muted">
            {photo ? "Choose the part to show." : "Only you and EverGrace staff can see it."}
          </Dialog.Description>
          {error ? <p role="alert" className="m-0 mb-4 font-semibold text-warn">{error}</p> : null}

          {photo ? (
            <PhotoCropper picture={photo} saving={busy} onSave={upload} onBack={() => setPhoto(null)} />
          ) : (
            <>
              <input
                ref={file}
                type="file"
                accept="image/*"
                aria-label="Choose a photo of yours"
                className="sr-only"
                tabIndex={-1}
                onChange={(event) => {
                  void openPhoto(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />
              <Button size="lg" className="w-full" disabled={busy} onClick={() => file.current?.click()}>
                <UploadIcon /> Use a photo
              </Button>

              <h3 className="mb-3 mt-7 text-[1.15em]">Or pick a drawing</h3>
              <ul role="list" className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(92px,1fr))] gap-3 p-0">
                {AVATARS.map(({ path, label }) => (
                  <li key={path}>
                    <button
                      type="button"
                      aria-pressed={avatar === path}
                      disabled={busy}
                      onClick={() => save(() => chooseAvatar(path))}
                      className={cn(
                        "flex w-full flex-col items-center gap-1.5 rounded-card border-2 p-2 font-semibold transition-colors hover:bg-accent-soft",
                        avatar === path ? "border-accent bg-accent-soft" : "border-transparent",
                      )}
                    >
                      <Avatar name={label} src={path} className="h-[68px] w-[68px]" />
                      {label}
                    </button>
                  </li>
                ))}
              </ul>

              <div className="mt-6 flex flex-wrap justify-between gap-3 border-t border-line pt-5">
                {avatar ? (
                  <Button variant="outline" disabled={busy} onClick={() => save(() => chooseAvatar(null))}>
                    Remove my picture
                  </Button>
                ) : <span />}
                <Dialog.Close asChild>
                  <Button variant="outline" disabled={busy}>Close</Button>
                </Dialog.Close>
              </div>
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
