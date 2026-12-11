"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { clearSafetyFlag, setSafetyFlag } from "@/actions/admin-video";
import { ConfirmButton } from "@/components/admin/confirm-button";
import { Button } from "@/components/ui/button";
import { Field, Select, Textarea } from "@/components/ui/field";
import { RISK_LABEL, RISK_LEVELS } from "@/lib/domain";
import type { VideoForEdit } from "@/lib/queries";

/** Set, change or clear a video's safety flag (final project). */
export function SafetyFlagForm({
  videoId,
  flag,
}: {
  videoId: string;
  flag: VideoForEdit["safetyFlag"];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function submit(formData: FormData) {
    setMessage(null);
    setError(null);

    startTransition(async () => {
      const result = await setSafetyFlag({
        videoId,
        riskLevel: formData.get("riskLevel"),
        note: formData.get("note") ?? "",
      });
      if (!result.ok) {
        setError(result.message ?? "Something went wrong.");
        return;
      }
      setMessage(result.message ?? "Saved.");
      router.refresh();
    });
  }

  return (
    // onSubmit, not action: a form action resets the fields afterwards, 
    // so a refused High would quietly fall back to the saved level.
    <form
      onSubmit={(event) => {
        event.preventDefault();
        submit(new FormData(event.currentTarget));
      }}
    >
      <Field
        label="Risk level"
        htmlFor="riskLevel"
        hint="Moderate shows a warning. High also asks members to confirm before playing. Raising to High notifies members who saved the video."
      >
        <Select id="riskLevel" name="riskLevel" defaultValue={flag?.riskLevel ?? "LOW"}>
          {RISK_LEVELS.map((level) => (
            <option key={level} value={level}>
              {RISK_LABEL[level]}
            </option>
          ))}
        </Select>
      </Field>

      <Field
        label="Warning note"
        htmlFor="note"
        className="mt-4"
        hint="What members read before they press play. Required for Moderate and High."
      >
        <Textarea id="note" name="note" maxLength={500} defaultValue={flag?.note ?? ""} />
      </Field>

      {flag ? (
        <p className="m-0 mt-4 text-[0.95em] text-muted">
          Last changed by {flag.updatedByName}, {flag.updatedAtLabel.toLowerCase()}
        </p>
      ) : (
        <p className="m-0 mt-4 text-[0.95em] text-muted">This video has no safety flag.</p>
      )}

      {error ? (
        <p className="mt-4 font-semibold text-warn" role="alert">
          {error}
        </p>
      ) : null}
      {message ? (
        <p className="mt-4 font-semibold text-success" role="status">
          {message}
        </p>
      ) : null}

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
        {flag ? (
          <ConfirmButton
            label="Clear flag"
            title="Clear this safety flag?"
            description="Members will no longer see a badge or warning on this video."
            confirmLabel="Clear flag"
            onConfirm={async () => {
              const result = await clearSafetyFlag({ videoId });
              if (result.ok) router.refresh();
              return result;
            }}
          />
        ) : (
          <span />
        )}
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : flag ? "Update flag" : "Add flag"}
        </Button>
      </div>
    </form>
  );
}
