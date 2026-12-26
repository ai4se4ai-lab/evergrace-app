"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";

import { PlanModalProvider } from "@/components/plan-modal";
import { PreferencesProvider } from "@/components/preferences-provider";
import type { Viewer } from "@/lib/auth";
import type { Preferences } from "@/lib/validation";

/**
 * Goes between a plain element and content that may still be arriving. React
 * loses its place when a plain element has to wait for its direct child, then
 * reports a mismatch (#418) and draws the whole page again. A component waits
 * safely. Seen in about 1 in 100 Firefox page loads.
 */
export function Slot({ children }: { children: React.ReactNode }) {
  return children;
}

export function AppProviders({
  preferences,
  viewer,
  children,
}: {
  preferences: Preferences;
  viewer: Viewer | null;
  children: React.ReactNode;
}) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 15_000, refetchOnWindowFocus: false },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <PreferencesProvider initial={preferences}>
        <PlanModalProvider currentPlan={viewer?.plan ?? "BASIC"} signedIn={Boolean(viewer)}>
          {children}
        </PlanModalProvider>
      </PreferencesProvider>
    </QueryClientProvider>
  );
}
