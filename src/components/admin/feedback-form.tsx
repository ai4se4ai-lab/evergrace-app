"use client";

import { useId, useRef, useState } from "react";

import { cleanPicture } from "@/components/admin/upload";
import { useDataRefresh } from "@/components/admin/use-data-refresh";
import { UploadIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { ACCEPT, fileProblem, MAX_FILES, type FeedbackKind } from "@/lib/feedback";
import { cn } from "@/lib/utils";

const CHOICES: Record<FeedbackKind, { label: string; about: string; details: string; hint: string }> = {
  bug: {
    label: "Something is broken",
    about: "It fails, looks wrong or confuses people",
    details: "What happened?",
    hint: "What did you click, what did you see, and what did you expect instead?",
  },
  feature: {
    label: "I have an idea",
    about: "Something new, or a better way",
    details: "What would you like?",
    hint: "What should it do, and who would it help?",
  },
};

const sizeOf = (bytes: number) => (bytes < 1024 ** 2 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 ** 2).toFixed(1)} MB`);

type Outcome = { ok: true; number: number; url: string } | { ok: false; message: string } | null;

export function FeedbackForm({ isPublic }: { isPublic: boolean }) {
  const refresh = useDataRefresh();
  const hint = useId();
  const form = useRef<HTMLFormElement>(null);
  const [kind, setKind] = useState<FeedbackKind>("bug");
  const [files, setFiles] = useState<File[]>([]);
  const [fileError, setFileError] = useState<string>();
  const [preparing, setPreparing] = useState(false);
  const [sending, setSending] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>(null);
  const busy = preparing || sending;

  async function add(chosen: File[]) {
    if (chosen.length === 0 || busy) return;
    setFileError(undefined);
    setPreparing(true);
    const ready: File[] = [];
    let problem: string | null = null;
    for (const file of chosen) {
      try {
        const cleaned = await cleanPicture(file);
        const wrong = fileProblem(cleaned);
        if (wrong) problem = wrong;
        else ready.push(cleaned);
      } catch {
        problem = `“${file.name}” can’t be read as a picture.`;
      }
    }
    if (files.length + ready.length > MAX_FILES) problem = `You can attach up to ${MAX_FILES} files.`;
    setFiles([...files, ...ready].slice(0, MAX_FILES));
    if (problem) setFileError(problem);
    setPreparing(false);
  }

  async function send(data: FormData) {
    setSending(true);
    setOutcome(null);
    data.set("kind", kind);
    for (const file of files) data.append("files", file);
    try {
      const response = await fetch("/api/admin/feedback", { method: "POST", body: data });
      const answer = await response.json().catch(() => ({}));
      if (!response.ok) {
        setOutcome({ ok: false, message: answer.error ?? "The report wasn’t sent. Please try again." });
        return;
      }
      setOutcome({ ok: true, ...answer });
      form.current?.reset();
      setFiles([]);
      setFileError(undefined);
      refresh();
    } catch {
      setOutcome({ ok: false, message: "The connection was lost. Wait a minute, then reload the page to see if your report is listed before sending it again." });
    } finally {
      setSending(false);
    }
  }

  return (
    <form
      ref={form}
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy) void send(new FormData(event.currentTarget));
      }}
      // A screenshot can be pasted anywhere in the form.
      onPaste={(event) => {
        const pasted = [...event.clipboardData.files];
        if (pasted.length === 0) return;
        event.preventDefault();
        void add(pasted);
      }}
    >
      <fieldset className="m-0 mb-5 grid gap-3 border-0 p-0 sm:grid-cols-2">
        <legend className="mb-2 font-semibold">What is it about?</legend>
        {(Object.keys(CHOICES) as FeedbackKind[]).map((value) => (
          <label
            key={value}
            className={cn(
              "flex cursor-pointer items-start gap-3 rounded-control border-2 px-4 py-3",
              kind === value ? "border-accent bg-accent-soft" : "border-line bg-bg",
            )}
          >
            <input
              type="radio"
              name="kind"
              value={value}
              checked={kind === value}
              onChange={() => setKind(value)}
              className="mt-1 h-5 w-5 flex-none accent-[var(--accent)]"
            />
            <span>
              <span className="block font-bold">{CHOICES[value].label}</span>
              <span className="block text-[0.95em]">{CHOICES[value].about}</span>
            </span>
          </label>
        ))}
      </fieldset>

      <Field label="In a few words" htmlFor="title">
        <Input
          id="title"
          name="title"
          required
          minLength={3}
          maxLength={120}
          autoComplete="off"
          placeholder={kind === "bug" ? "The calendar won’t open on my phone" : "Print the class list"}
        />
      </Field>
      <Field label={CHOICES[kind].details} htmlFor="details" hint={CHOICES[kind].hint} className="mt-4">
        <Textarea id="details" name="details" required minLength={3} maxLength={5000} rows={6} />
      </Field>
      <Field label="Which page? (optional)" htmlFor="where" className="mt-4">
        <Input id="where" name="where" maxLength={200} autoComplete="off" placeholder="Calendar" />
      </Field>

      <div
        className="mt-5 rounded-[14px] border-2 border-dashed border-line bg-bg p-5 text-center"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          void add([...event.dataTransfer.files]);
        }}
      >
        <UploadIcon size={30} className="mx-auto mb-2 text-accent" />
        <label htmlFor="files" className="block cursor-pointer font-semibold">
          Add pictures or files (optional)
        </label>
        <p id={hint} className="m-0 mt-1 text-[0.95em] text-muted">
          Choose them, drop them here, or paste a screenshot. Up to {MAX_FILES} files, 10 MB each.
        </p>
        <input
          id="files"
          type="file"
          multiple
          accept={ACCEPT}
          aria-describedby={hint}
          disabled={busy}
          onChange={(event) => {
            const chosen = [...(event.target.files ?? [])];
            // So the same file can be chosen again after removing it.
            event.target.value = "";
            void add(chosen);
          }}
          className="mx-auto mt-3 block max-w-full"
        />
        {preparing ? <p role="status" className="m-0 mt-3 font-semibold">Getting your files ready…</p> : null}
        {fileError ? <p role="alert" className="m-0 mt-3 font-semibold text-warn">{fileError}</p> : null}
        {files.length > 0 ? (
          <ul role="list" aria-label="Files to send" className="m-0 mt-4 flex list-none flex-col gap-2 p-0 text-left">
            {files.map((file, index) => (
              <li key={`${index}-${file.name}`} className="flex items-center justify-between gap-3 rounded-control border-2 border-line px-4 py-2">
                <span className="min-w-0 break-words">
                  <strong className="break-all">{file.name}</strong> <span className="text-muted">{sizeOf(file.size)}</span>
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  aria-label={`Remove ${file.name}`}
                  onClick={() => setFiles(files.filter((_, other) => other !== index))}
                >
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <p role="note" className="m-0 mt-5 rounded-control border-2 border-[var(--notice-line)] bg-[var(--notice-bg)] px-4 py-3 text-[var(--notice-fg)]">
        <strong>
          {isPublic ? "Anyone on the internet can read reports and open their files." : "Everyone on the development team can read reports and open their files."}
        </strong>{" "}
        Leave out members’ names, email addresses and health details, and check your screenshots for them.
        The place a photo was taken is removed; videos and documents are sent as they are.
      </p>

      <div aria-live="polite" className="mt-4 empty:hidden">
        {outcome?.ok ? (
          <p className="m-0 rounded-control bg-success-soft px-4 py-3 font-semibold text-success">
            Thank you. Your report was sent as number {outcome.number}.{" "}
            <a href={outcome.url} target="_blank" rel="noreferrer" className="underline">
              See it on GitHub<span className="sr-only"> (opens in a new tab)</span>
            </a>
          </p>
        ) : outcome ? (
          <p className="m-0 rounded-control bg-warn-soft px-4 py-3 font-semibold text-warn">{outcome.message}</p>
        ) : null}
      </div>
      <Button type="submit" className="mt-5" disabled={busy}>
        {sending ? "Sending…" : "Send to the developers"}
      </Button>
    </form>
  );
}
