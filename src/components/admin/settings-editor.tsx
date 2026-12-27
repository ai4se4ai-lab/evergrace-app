"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useRef, useState, useTransition } from "react";

import { checkSettings, saveSettings } from "@/actions/admin-settings";
import { ActionMessage, type ActionOutcome } from "@/components/admin/action-message";
import { useDataRefresh } from "@/components/admin/use-data-refresh";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import type { SettingGroupId, SettingsReview, ShownField } from "@/lib/settings-fields";

type Request = { groups: SettingGroupId[]; action: "change" | "off" | "original"; values: Record<string, string> };

const OFFLINE = "We couldn’t reach the server. Please try again.";

/** Edit, turn off, or go back: each is tried out, shown, and confirmed before it counts. */
export function SettingsEditor({
  id,
  title,
  fields,
  changed,
  live,
}: {
  id: SettingGroupId;
  title: string;
  fields: ShownField[];
  changed: boolean;
  /** Whether there is anything to turn off. */
  live: boolean;
}) {
  const [asked, setAsked] = useState<"edit" | Request | null>(null);
  const [outcome, setOutcome] = useState<ActionOutcome>(null);
  const only = (action: "off" | "original"): Request => ({ groups: [id], action, values: {} });

  return (
    <div className="basis-full">
      <div className="flex flex-wrap gap-2.5">
        <Button variant="outline" size="sm" onClick={() => setAsked("edit")}>
          Edit<span className="sr-only"> {title}</span>
        </Button>
        {live ? (
          <Button variant="outline" size="sm" onClick={() => setAsked(only("off"))}>
            Turn off<span className="sr-only"> {title}</span>
          </Button>
        ) : null}
        {changed ? (
          <Button variant="outline" size="sm" onClick={() => setAsked(only("original"))}>
            Back to original<span className="sr-only"> {title}</span>
          </Button>
        ) : null}
      </div>
      <div className="mt-3 empty:hidden [&>div]:mb-0">
        <ActionMessage outcome={asked ? null : outcome} />
      </div>
      <SettingsDialog title={title} id={id} fields={fields} asked={asked} onClose={() => setAsked(null)} onDone={setOutcome} />
    </div>
  );
}

/** Every change at once, back to what the server was started with. */
export function ResetAllSettings({ groups }: { groups: SettingGroupId[] }) {
  const [asked, setAsked] = useState<Request | null>(null);
  const [outcome, setOutcome] = useState<ActionOutcome>(null);
  return (
    <div>
      {groups.length > 0 ? (
        <Button variant="outline" size="sm" onClick={() => setAsked({ groups, action: "original", values: {} })}>
          Reset everything to original
        </Button>
      ) : null}
      <div className="mt-3 empty:hidden [&>div]:mb-0">
        <ActionMessage outcome={asked ? null : outcome} />
      </div>
      <SettingsDialog title="All settings" fields={[]} asked={asked} onClose={() => setAsked(null)} onDone={setOutcome} />
    </div>
  );
}

function SettingsDialog({
  title,
  id,
  fields,
  asked,
  onClose,
  onDone,
}: {
  title: string;
  id?: SettingGroupId;
  fields: ShownField[];
  asked: "edit" | Request | null;
  onClose: () => void;
  onDone: (outcome: ActionOutcome) => void;
}) {
  const refresh = useDataRefresh();
  return (
    <Dialog.Root open={asked !== null} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="animate-fade fixed inset-0 z-[70] bg-[rgba(20,17,14,.55)]" />
        <Dialog.Content
          aria-describedby={undefined}
          // Typed settings should not vanish with a stray click.
          onInteractOutside={(event) => event.preventDefault()}
          className="animate-fadeup fixed inset-x-3 top-[4vh] z-[71] mx-auto max-h-[92vh] max-w-[640px] overflow-y-auto rounded-modal border-2 border-line bg-surface p-5 shadow-modal sm:p-7"
        >
          {asked ? (
            <Steps
              title={title}
              id={id}
              fields={fields}
              asked={asked}
              onDone={(outcome) => {
                onDone(outcome);
                onClose();
                refresh();
              }}
            />
          ) : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Steps({
  title,
  id,
  fields,
  asked,
  onDone,
}: {
  title: string;
  id?: SettingGroupId;
  fields: ShownField[];
  asked: "edit" | Request;
  onDone: (outcome: ActionOutcome) => void;
}) {
  const editing = asked === "edit";
  const [values, setValues] = useState(() => Object.fromEntries(fields.map((field) => [field.name, field.value])));
  const [reviewed, setReviewed] = useState<{ request: Request; review: SettingsReview } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checking, startCheck] = useTransition();

  function check(request: Request) {
    setError(null);
    startCheck(async () => {
      try {
        const result = await checkSettings(request);
        if (result.ok) setReviewed({ request, review: result.review });
        else setError(result.message);
      } catch {
        setError(OFFLINE);
      }
    });
  }

  // Turning off and going back have nothing to fill in, so they start at the check.
  const started = useRef(false);
  useEffect(() => {
    if (asked === "edit" || started.current) return;
    started.current = true;
    check(asked);
  });

  if (reviewed) {
    return <Review title={title} {...reviewed} onBack={editing ? () => setReviewed(null) : undefined} onDone={onDone} />;
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (editing && id) check({ groups: [id], action: "change", values });
      }}
    >
      <Dialog.Title className="m-0 text-[1.5em]">{title}</Dialog.Title>
      {editing ? (
        <>
          <p className="m-0 mt-1 text-muted">Your changes are tried out first. Nothing is saved until you confirm.</p>
          <div className="mt-5 grid gap-4">
            {fields.map((field) =>
              field.toggle ? (
                <label key={field.name} className="flex min-h-touch items-center gap-3 font-semibold">
                  <input
                    type="checkbox"
                    checked={values[field.name] === "true"}
                    onChange={(event) => setValues({ ...values, [field.name]: String(event.target.checked) })}
                    className="h-6 w-6 flex-none accent-[var(--accent)]"
                  />
                  {field.label}
                </label>
              ) : (
                <Field key={field.name} label={field.label} htmlFor={field.name} hint={field.hint}>
                  <Input
                    id={field.name}
                    type={field.secret ? "password" : "text"}
                    autoComplete={field.secret ? "new-password" : "off"}
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder={field.secret && field.present ? "Saved. Leave empty to keep it." : undefined}
                    value={values[field.name]}
                    onChange={(event) => setValues({ ...values, [field.name]: event.target.value })}
                  />
                </Field>
              ),
            )}
          </div>
        </>
      ) : null}
      {checking ? <p role="status" className="m-0 mt-5 font-semibold text-muted">Checking. This can take a few seconds…</p> : null}
      {error ? <p role="alert" className="m-0 mt-5 font-semibold text-warn">{error}</p> : null}
      <div className="mt-6 flex flex-wrap justify-end gap-3 border-t border-line pt-5">
        <Dialog.Close asChild><Button variant="outline">Cancel</Button></Dialog.Close>
        {editing ? <Button type="submit" disabled={checking}>Check changes</Button> : null}
      </div>
    </form>
  );
}

function Review({
  title,
  request,
  review,
  onBack,
  onDone,
}: {
  title: string;
  request: Request;
  review: SettingsReview;
  onBack?: () => void;
  onDone: (outcome: ActionOutcome) => void;
}) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const refused = review.problems.length > 0;
  const heading = useRef<HTMLHeadingElement>(null);
  // The form this replaces held the focus.
  useEffect(() => heading.current?.focus(), []);

  function save(event: React.FormEvent) {
    event.preventDefault();
    if (refused) return;
    setError(null);
    startSaving(async () => {
      try {
        const result = await saveSettings(request, { stamp: review.stamp, password });
        if (result.ok) onDone(result);
        else setError(result.message ?? "That didn’t save. Please try again.");
      } catch {
        setError(OFFLINE);
      }
    });
  }

  return (
    <form onSubmit={save}>
      <Dialog.Title ref={heading} tabIndex={-1} className="m-0 text-[1.5em] outline-none">
        {refused ? "This can’t be saved yet" : request.action === "original" ? "Go back to the original?" : request.action === "off" ? "Turn this off?" : "Use these settings?"}
      </Dialog.Title>
      <p className="m-0 mt-1 text-muted">{title}</p>

      <Points title="To put right" items={review.problems} className="border-[var(--notice-line)] bg-[var(--notice-bg)] text-[var(--notice-fg)]" />
      <Points title="Checked" items={review.passed} className="border-success bg-success-soft" />
      <Points title="Before you go on" items={review.warnings} className="border-warn bg-warn-soft" />

      {review.changes.length > 0 ? (
        <>
          <h3 className="m-0 mb-2 mt-5 text-[1.1em]">What changes</h3>
          <dl className="m-0 grid gap-2">
            {review.changes.map((change) => (
              <div key={change.name} className="border-b border-line pb-2">
                <dt className="font-semibold">{change.label}</dt>
                <dd className="m-0 break-all">
                  <span className="text-muted">{change.from}</span> <span aria-hidden>→</span><span className="sr-only"> becomes </span> <strong>{change.to}</strong>
                </dd>
              </div>
            ))}
          </dl>
        </>
      ) : null}

      {refused ? null : (
        <Field className="mt-5" label="Your password, to confirm" htmlFor="settings-password" error={error ?? undefined}>
          <Input id="settings-password" type="password" required autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} />
        </Field>
      )}

      <div className="mt-6 flex flex-wrap justify-end gap-3 border-t border-line pt-5">
        {onBack ? <Button variant="outline" onClick={onBack} disabled={saving}>Back to editing</Button> : null}
        <Dialog.Close asChild><Button variant="outline">Cancel</Button></Dialog.Close>
        {refused ? null : <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Confirm"}</Button>}
      </div>
    </form>
  );
}

function Points({ title, items, className }: { title: string; items: string[]; className: string }) {
  if (items.length === 0) return null;
  return (
    <div className={`mt-5 rounded-control border-2 px-4 py-3 ${className}`}>
      <strong className="block">{title}</strong>
      <ul className="m-0 mt-1 grid list-disc gap-1 pl-5">{items.map((item) => <li key={item}>{item}</li>)}</ul>
    </div>
  );
}
