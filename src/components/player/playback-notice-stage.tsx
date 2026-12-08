"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useState, useTransition } from "react";

import { acknowledgePlaybackNotices } from "@/actions/playback";
import { useDataRefresh } from "@/components/admin/use-data-refresh";
import { MagicLinkForm } from "@/components/magic-link-form";
import { Button, ButtonLink, TextLink } from "@/components/ui/button";
import { getPlaybackNoticeCopy, PLAYBACK_NOTICE_DISCLAIMER } from "@/content/playback-notices";
import type { NoticeVersion } from "@/lib/playback-gate";
import { withVideoReturnPath } from "@/lib/search-params";

/**
 * Pre-playback safety notice (Nursing checklist item 28).
 *
 * Shown in place of the player while `getVideoDetail` reports outstanding
 * notices. The playable source never reaches this component: the server
 * withholds it until an acknowledgement is stored, so closing the dialog or
 * editing the page cannot start the video. This is the presentation of that
 * decision, like `LockedStage`, not the enforcement.
 */
export function PlaybackNoticeStage({
  videoId,
  slug,
  title,
  notices,
  signedIn,
}: {
  videoId: string;
  slug: string;
  title: string;
  notices: NoticeVersion[];
  signedIn: boolean;
}) {
  const [open, setOpen] = useState(true);
  const plural = notices.length > 1;

  return (
    <div className="overflow-hidden rounded-[18px] border-2 border-line">
      <div className="flex aspect-video flex-col items-center justify-center gap-5 bg-[repeating-linear-gradient(45deg,#3a342d,#3a342d_16px,#332e28_16px,#332e28_32px)] px-8 text-center">
        <span
          className="flex h-16 w-16 items-center justify-center rounded-full bg-[rgba(44,40,36,.72)] text-[1.9em] text-white"
          aria-hidden
        >
          ⚠
        </span>
        <p className="m-0 max-w-[40ch] text-[1.2em] font-semibold text-white">
          Before you play {title}
        </p>
        <p className="m-0 max-w-[44ch] text-[#d8cebd]">
          {plural
            ? `Please read ${notices.length} short safety notices first. The video starts once you have confirmed them.`
            : "Please read a short safety notice first. The video starts once you have confirmed it."}
        </p>
        <Button size="lg" onClick={() => setOpen(true)}>
          {plural ? "Read the safety notices" : "Read the safety notice"}
        </Button>
      </div>

      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[90] bg-[rgba(20,17,14,.55)]" />
          <Dialog.Content className="animate-fadeup fixed left-1/2 top-1/2 z-[91] max-h-[90vh] w-[600px] max-w-[calc(100vw-32px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[22px] border-2 border-line bg-surface p-[30px]">
            <div className="mb-1.5 flex items-start justify-between gap-4">
              <Dialog.Title className="m-0 text-[1.8em]">Before you play</Dialog.Title>
              <Dialog.Close
                className="min-h-touch rounded-control px-2.5 text-[1.6em] leading-none text-muted hover:bg-accent-soft"
                aria-label="Close"
              >
                ✕
              </Dialog.Close>
            </div>

            <Dialog.Description className="mb-4 mt-1 text-[1.1em] text-muted">
              {plural
                ? `${title} has ${notices.length} safety notices.`
                : `${title} has a safety notice.`}
            </Dialog.Description>

            <ul role="list" className="m-0 flex list-none flex-col gap-3 p-0">
              {notices.map((version) => {
                const copy = getPlaybackNoticeCopy(version);
                return (
                  <li
                    key={version}
                    className="rounded-[14px] border-2 border-[var(--notice-line)] bg-[var(--notice-bg)] px-[18px] py-4 text-[var(--notice-fg)]"
                  >
                    <strong className="block text-[1.1em]">{copy.label}</strong>
                    <span className="mt-1 block text-[1.05em]">{copy.body}</span>
                  </li>
                );
              })}
            </ul>
            <p className="mb-0 mt-3 text-[0.95em] text-muted">{PLAYBACK_NOTICE_DISCLAIMER}</p>

            <div className="mt-6 border-t border-line pt-5">
              {signedIn ? (
                <AcknowledgeActions videoId={videoId} notices={notices} plural={plural} />
              ) : (
                <SignInToAcknowledge slug={slug} plural={plural} />
              )}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}

function AcknowledgeActions({
  videoId,
  notices,
  plural,
}: {
  videoId: string;
  notices: NoticeVersion[];
  plural: boolean;
}) {
  const refresh = useDataRefresh();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function acknowledge() {
    setError(null);
    startTransition(async () => {
      const result = await acknowledgePlaybackNotices({ videoId, noticeVersions: notices });
      if (!result.ok) {
        setError(result.message ?? "We couldn’t save that. Please try again.");
        return;
      }
      // The server now releases the video; re-render the page to show the player.
      refresh();
    });
  }

  return (
    <div>
      <p className="m-0 mb-4 text-[1.05em]">
        {plural
          ? "By continuing, you confirm you have read these notices."
          : "By continuing, you confirm you have read this notice."}
      </p>
      <div className="flex flex-wrap gap-3">
        <Button size="lg" onClick={acknowledge} disabled={pending}>
          {pending ? "One moment…" : "I understand, start the video"}
        </Button>
        <ButtonLink href="/library" size="lg" variant="outline">
          Go back to the library
        </ButtonLink>
      </div>
      {error ? (
        <p role="alert" className="mb-0 mt-4 font-semibold text-warn">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function SignInToAcknowledge({ slug, plural }: { slug: string; plural: boolean }) {
  const returnTo = `/library/${slug}`;

  return (
    <div>
      <p className="m-0 mb-4 text-[1.05em]">
        {plural
          ? "Sign in to confirm these notices and watch. We will bring you straight back to this video."
          : "Sign in to confirm this notice and watch. We will bring you straight back to this video."}
      </p>
      <MagicLinkForm returnTo={returnTo} />
      <p className="mb-0 mt-4 text-center">
        New here?{" "}
        <TextLink href={withVideoReturnPath("/onboarding", returnTo)}>Create a free account</TextLink>
      </p>
    </div>
  );
}
