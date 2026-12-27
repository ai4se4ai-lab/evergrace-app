"use client";

import { useState } from "react";

import { sendPicture } from "@/components/admin/upload";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";

/** Upload a picture, or paste the address of one. Submits as an ordinary text field. */
export function ImageField({
  name,
  label,
  initial,
  onChange,
}: {
  name: string;
  label: string;
  initial: string | null;
  onChange?: (url: string) => void;
}) {
  const [url, show] = useState(initial ?? "");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  function setUrl(next: string) {
    show(next);
    onChange?.(next);
  }

  async function upload(file: File | undefined) {
    if (!file) return;
    setError(undefined);
    setBusy(true);
    try {
      setUrl(await sendPicture(file));
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Field label={label} htmlFor={name} error={error} hint="PNG, JPEG or WebP. Large photos are made smaller for you.">
      <div className="flex flex-wrap items-center gap-3">
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt="" className="h-16 w-24 flex-none rounded-control object-cover" />
        ) : null}
        <Input
          id={name}
          name={name}
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          placeholder="https://… or choose a file"
          className="min-w-[200px] flex-1"
        />
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          aria-label={`Choose a file for ${label.toLowerCase()}`}
          disabled={busy}
          onChange={(event) => void upload(event.target.files?.[0])}
          className="max-w-full"
        />
        {url ? (
          <Button variant="outline" size="sm" onClick={() => setUrl("")}>
            Clear picture
          </Button>
        ) : null}
      </div>
      {busy ? <p className="m-0 mt-2 font-semibold">Uploading…</p> : null}
    </Field>
  );
}
