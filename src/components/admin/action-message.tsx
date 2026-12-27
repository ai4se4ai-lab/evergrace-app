import Link from "next/link";

import { SetupDialog } from "@/components/setup-dialog";
import type { SetupNotice } from "@/lib/setup";

export type ActionOutcome = {
  ok: boolean;
  message?: string;
  devUrl?: string;
  setup?: SetupNotice;
} | null;

export function ActionMessage({ outcome }: { outcome: ActionOutcome }) {
  if (!outcome?.message) return null;
  return (
    <div className="mb-4 rounded-control border-2 border-line bg-bg px-4 py-3">
      <p role={outcome.ok ? "status" : "alert"} className="m-0 font-semibold">
        {outcome.message}
      </p>
      {outcome.devUrl ? (
        <Link href={outcome.devUrl} className="break-all font-bold text-accent-dark underline">
          Open the link (local mode)
        </Link>
      ) : null}
      <SetupDialog notice={outcome.setup} />
    </div>
  );
}
