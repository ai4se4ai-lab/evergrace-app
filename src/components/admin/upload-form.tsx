"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";

import { createVideo, requestUploadTarget } from "@/actions/admin";
import { ImageField } from "@/components/admin/image-field";
import { sendFile } from "@/components/admin/upload";
import { UploadIcon } from "@/components/icons";
import { SetupDialog } from "@/components/setup-dialog";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import {
  ACCESS_LABEL,
  ACCESS_LEVELS,
  INTENSITIES,
  INTENSITY_LABEL,
  STANCES,
  STANCE_LABEL,
} from "@/lib/domain";
import type { SetupNotice } from "@/lib/setup";

type Option = { id: string; name: string };

/**
 * Upload flow (spec §6.10). The file goes to Mux when that is configured and to
 * this app otherwise; the server says which. The video row is created once the
 * file has arrived, and publishes by itself when processing finishes.
 */
export function UploadForm({
  categories,
  masters,
  levels,
}: {
  categories: Option[];
  masters: Option[];
  levels: Option[];
}) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [setup, setSetup] = useState<SetupNotice | null>(null);
  const [source, setSource] = useState<"file" | "link">("file");
  const [progress, setProgress] = useState<number | null>(null);

  function submit(formData: FormData) {
    setError(null);
    setStatus(null);

    startTransition(async () => {
      let uploadId: string | undefined;
      let mediaKey: string | undefined;

      if (source === "file") {
        const file = fileRef.current?.files?.[0];
        if (!file) {
          setError("Choose a video file to upload.");
          return;
        }
        try {
          const target = await requestUploadTarget();
          if ("setup" in target) {
            setSetup(target.setup);
            return;
          }
          setProgress(0);
          const answer = await sendFile<{ mediaKey?: string }>(target.uploadUrl, file, setProgress);
          uploadId = target.uploadId;
          mediaKey = answer.mediaKey;
        } catch (cause) {
          setError((cause as Error).message);
          return;
        } finally {
          setProgress(null);
        }
      }

      const result = await createVideo({
        title: formData.get("title"),
        categoryId: formData.get("categoryId"),
        masterId: formData.get("masterId") || undefined,
        levelId: formData.get("levelId") || undefined,
        access: formData.get("access"),
        intensity: formData.get("intensity"),
        stance: formData.get("stance"),
        durationMinutes: formData.get("durationMinutes"),
        summary: formData.get("summary") || undefined,
        sourceUrl: source === "link" ? formData.get("sourceUrl") : "",
        thumbnailUrl: formData.get("thumbnailUrl") || "",
        earlyAccessUntil: formData.get("earlyAccessUntil") || "",
        mediaKey,
        publishImmediately: formData.get("publishImmediately") === "on",
        uploadId,
      });

      if (!result.ok) {
        setError(result.message ?? "Something went wrong.");
        return;
      }

      setStatus(result.message ?? "Created.");
      router.push("/admin/videos");
    });
  }

  return (
    <form
      // Not `action`: React would clear every field when the action fails.
      onSubmit={(event) => {
        event.preventDefault();
        submit(new FormData(event.currentTarget));
      }}
    >
      <SetupDialog notice={setup} />
      <fieldset className="mb-4 flex flex-wrap gap-5 border-0 p-0">
        <legend className="mb-2 font-semibold">Where is the video?</legend>
        {(
          [
            ["file", "Upload a file"],
            ["link", "It’s already online"],
          ] as const
        ).map(([value, label]) => (
          <label key={value} className="flex min-h-touch cursor-pointer items-center gap-2.5">
            <input
              type="radio"
              name="source"
              checked={source === value}
              onChange={() => setSource(value)}
              className="h-5 w-5 accent-[var(--accent)]"
            />
            {label}
          </label>
        ))}
      </fieldset>

      {source === "file" ? (
        <div className="mb-5 rounded-[14px] border-2 border-dashed border-line bg-bg p-7 text-center">
          <UploadIcon size={34} className="mx-auto mb-2 text-accent" />
          <label htmlFor="file" className="block cursor-pointer font-semibold">
            Choose a video file
          </label>
          <input
            ref={fileRef}
            id="file"
            type="file"
            accept="video/mp4,video/quicktime,video/webm"
            className="mx-auto mt-3 block max-w-full"
          />
          <div className="mt-1 text-[0.95em] text-muted">MP4, MOV or WebM · up to 2 GB</div>
          {progress !== null ? (
            <div className="mt-4">
              <progress
                value={progress}
                max={100}
                aria-label="Upload progress"
                className="h-3 w-full accent-[var(--accent)]"
              />
              <p className="m-0 mt-1 font-semibold text-accent-dark">
                {progress < 100 ? `Uploading… ${progress}%` : "Finishing…"}
              </p>
            </div>
          ) : null}
        </div>
      ) : (
        <Field
          label="Address of the video file"
          htmlFor="sourceUrl"
          className="mb-5"
          hint="A direct link to an MP4 or WebM file. Anyone with the link can open it, so upload Members and Premium videos instead."
        >
          <Input
            id="sourceUrl"
            name="sourceUrl"
            type="url"
            required
            placeholder="https://example.com/session.mp4"
          />
        </Field>
      )}

      <Field label="Title" htmlFor="title">
        <Input id="title" name="title" required placeholder="e.g. Gentle Evening Stretch" />
      </Field>

      <Field label="Summary (optional)" htmlFor="summary" className="mt-4">
        <Textarea
          id="summary"
          name="summary"
          placeholder="What will a member do in this session, and how will they feel afterwards?"
        />
      </Field>

      <div className="mt-4 grid gap-3.5 sm:grid-cols-2">
        <Field label="Category" htmlFor="categoryId">
          <Select id="categoryId" name="categoryId" required defaultValue={categories[0]?.id ?? ""}>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="Access level" htmlFor="access">
          <Select id="access" name="access" defaultValue="MEMBERS">
            {ACCESS_LEVELS.map((access) => (
              <option key={access} value={access}>
                {ACCESS_LABEL[access]}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="Master (optional)" htmlFor="masterId">
          <Select id="masterId" name="masterId" defaultValue="">
            <option value="">No master</option>
            {masters.map((master) => (
              <option key={master.id} value={master.id}>
                {master.name}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="Skill level (optional)" htmlFor="levelId">
          <Select id="levelId" name="levelId" defaultValue="">
            <option value="">No level</option>
            {levels.map((level) => (
              <option key={level.id} value={level.id}>
                {level.name}
              </option>
            ))}
          </Select>
        </Field>

        <Field
          label="Duration (minutes)"
          htmlFor="durationMinutes"
          hint="Corrected from the file after an upload."
        >
          <Input
            id="durationMinutes"
            name="durationMinutes"
            type="number"
            min={1}
            max={180}
            required
            defaultValue={10}
          />
        </Field>

        <Field label="Intensity" htmlFor="intensity">
          <Select id="intensity" name="intensity" defaultValue="GENTLE">
            {INTENSITIES.map((intensity) => (
              <option key={intensity} value={intensity}>
                {INTENSITY_LABEL[intensity]}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="Stance" htmlFor="stance">
          <Select id="stance" name="stance" defaultValue="SEATED">
            {STANCES.map((stance) => (
              <option key={stance} value={stance}>
                {STANCE_LABEL[stance]}
              </option>
            ))}
          </Select>
        </Field>

        <Field
          label="Early access until (optional)"
          htmlFor="earlyAccessUntil"
          hint="Premium members only, up to and including this day."
        >
          <Input id="earlyAccessUntil" name="earlyAccessUntil" type="date" />
        </Field>
      </div>

      <div className="mt-4">
        <ImageField name="thumbnailUrl" label="Picture (optional)" initial={null} />
      </div>

      <label className="mt-5 flex items-center gap-3">
        <input
          type="checkbox"
          name="publishImmediately"
          defaultChecked
          className="h-5 w-5 accent-[var(--accent)]"
        />
        <span className="font-semibold">
          Publish as soon as it’s ready, and tell members who follow its topics
        </span>
      </label>

      {error ? (
        <p className="mt-4 font-semibold text-warn" role="alert">
          {error}
        </p>
      ) : null}
      {status ? (
        <p className="mt-4 font-semibold text-success" role="status">
          {status}
        </p>
      ) : null}

      <div className="mt-7 flex justify-end gap-3">
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? "Working…" : "Create video"}
        </Button>
      </div>
    </form>
  );
}
