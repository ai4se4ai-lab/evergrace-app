"use client";

import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
  RISK_LABEL,
  requiresAcknowledgement,
  requiresSafetyWarning,
  type RiskLevel,
} from "@/lib/domain";

/**
 * Shows the safety warning before playback (final project, Nursing #28).
 *
 * - No flag or LOW: the player shows as normal.
 * - MODERATE: a warning banner above the player. The player still works.
 * - HIGH: the banner, and the player is replaced by an acknowledgement box
 *   until the member clicks "I understand the safety risk".
 *
 * The click is not saved. Reloading or coming back shows the gate again, as the
 * Mini-Project 1 use case says. The rules come from domain.ts, so this
 * component only decides how the warning looks.
 */
export function SafetyGate({
  riskLevel,
  note,
  children,
}: {
  riskLevel: RiskLevel | null;
  note: string | null;
  children: ReactNode;
}) {
  const flag = riskLevel ? { riskLevel } : null;
  const [acknowledged, setAcknowledged] = useState(false);

  if (!riskLevel || !requiresSafetyWarning(flag)) return <>{children}</>;

  const gated = requiresAcknowledgement(flag) && !acknowledged;

  return (
    <div>
      <section
        aria-labelledby="safety-warning-title"
        className="mb-4 rounded-[18px] border-2 border-warn bg-warn-soft px-6 py-5"
      >
        <h2 id="safety-warning-title" className="m-0 text-[1.2em] text-warn">
          <span aria-hidden>⚠ </span>
          Safety note: {RISK_LABEL[riskLevel].toLowerCase()}
        </h2>
        {note ? <p className="m-0 mt-2 max-w-prose text-[1.08em] text-fg">{note}</p> : null}
      </section>

      {gated ? (
        <div className="flex aspect-video flex-col items-center justify-center gap-5 rounded-[18px] border-2 border-line bg-surface px-8 text-center">
          <p className="m-0 max-w-prose text-[1.15em] font-semibold">
            Please read the safety note above before you start this video.
          </p>
          <Button size="lg" onClick={() => setAcknowledged(true)}>
            I understand the safety risk
          </Button>
        </div>
      ) : (
        children
      )}
    </div>
  );
}
