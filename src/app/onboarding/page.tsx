import type { Metadata } from "next";

import { CheckInWizard } from "@/components/check-in-wizard";
import { getViewer } from "@/lib/auth";
import { getVideoReturnPath } from "@/lib/search-params";

export const metadata: Metadata = { title: "Health check-in" };

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const [viewer, { next }] = await Promise.all([getViewer(), searchParams]);

  return (
    <main className="mx-auto max-w-[760px] px-7 pb-20 pt-12">
      <CheckInWizard signedIn={Boolean(viewer)} returnTo={getVideoReturnPath(next)} />
    </main>
  );
}
