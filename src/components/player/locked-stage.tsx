"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { confirmSafety } from "@/actions/member";
import { LockIcon } from "@/components/icons";
import { usePlanModal } from "@/components/plan-modal";
import { Button, ButtonLink } from "@/components/ui/button";
import type { AccessLevel } from "@/lib/domain";
import { lockMessage, upgradeMessage } from "@/lib/lock-copy";
import type { Lock } from "@/lib/queries";

/**
 * Locked playback surface. The media URL never reaches this component —
 * `getVideoDetail` strips it server-side — so this is a presentation of a
 * decision already enforced, not the enforcement itself (spec §6.7).
 */
export function LockedStage({
  title,
  slug,
  access,
  lock,
  signedIn,
}: {
  title: string;
  slug: string;
  access: AccessLevel;
  lock: Lock;
  signedIn: boolean;
}) {
  const planModal = usePlanModal();

  return (
    <div className="overflow-hidden rounded-[18px] border-2 border-line">
      <div className="flex min-h-[320px] flex-col items-center justify-center gap-5 bg-[repeating-linear-gradient(45deg,#3a342d,#3a342d_16px,#332e28_16px,#332e28_32px)] px-8 py-10 text-center md:aspect-video">
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[rgba(44,40,36,.72)] text-white">
          <LockIcon size={30} />
        </span>
        <p className="m-0 max-w-[40ch] text-[1.2em] font-semibold text-white">
          {lockMessage(title, access, lock)}
        </p>

        {!signedIn ? (
          <>
            <p className="m-0 max-w-[44ch] text-[#d8cebd]">
              Log in or create a free account to see what your plan unlocks.
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <ButtonLink href={`/login?next=/library/${slug}`} size="lg">
                Log in
              </ButtonLink>
              <ButtonLink
                href="/onboarding"
                size="lg"
                variant="ghost"
                className="border-2 border-white/40 text-white hover:bg-white/10"
              >
                Create a free account
              </ButtonLink>
            </div>
          </>
        ) : lock.reason === "SAFETY" ? (
          <SafetyClearance />
        ) : (
          <>
            <p className="m-0 max-w-[44ch] text-[#d8cebd]">
              {upgradeMessage(lock)} The roadmap and details below stay visible.
            </p>
            <Button
              size="lg"
              onClick={() => planModal.open({ title, access, lock, returnTo: `/library/${slug}` })}
            >
              See plans
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

/** The member decides, after advice. Retaking the check-in asks again (ACC-3). */
function SafetyClearance() {
  const router = useRouter();
  const [agreed, setAgreed] = useState(false);
  const [pending, startTransition] = useTransition();

  return (
    <div className="flex flex-col items-center gap-4">
      <label className="flex max-w-[46ch] cursor-pointer items-start gap-3 text-left text-white">
        <input
          type="checkbox"
          checked={agreed}
          onChange={(event) => setAgreed(event.target.checked)}
          className="mt-1 h-6 w-6 flex-none accent-[#5b9bd8]"
        />
        <span>
          I’ve talked to my doctor or physiotherapist, and they agree I can try moderate-intensity
          movement.
        </span>
      </label>
      <div className="flex flex-wrap justify-center gap-3">
        <Button
          size="lg"
          disabled={!agreed || pending}
          onClick={() =>
            startTransition(async () => {
              await confirmSafety();
              router.refresh();
            })
          }
        >
          {pending ? "One moment…" : "Unlock moderate sessions"}
        </Button>
        <ButtonLink
          href="/library?intensity=GENTLE"
          size="lg"
          variant="ghost"
          className="border-2 border-white/40 text-white hover:bg-white/10"
        >
          Show gentle sessions
        </ButtonLink>
      </div>
    </div>
  );
}
