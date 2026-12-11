import "server-only";

import { notifySavedMembersOfHighRisk } from "./notifications";
import { subscribeToFlagChanges, type FlagChange } from "./safety-flag-events";

/**
 * The one place that decides who listens to safety flag changes. The admin
 * action only calls publishFlagChange(), so it never depends on notification
 * or logging code directly. Adding a third reaction means one more line here.
 *
 * The guard stops the dev server from attaching the observers twice after a
 * hot reload.
 */

/** Keeps a server log line for every change, including a flag being cleared. */
export function logFlagChange(change: FlagChange): void {
  const from = change.previousLevel ?? "none";
  const to = change.newLevel ?? "cleared";
  console.info(
    `[safety-flag] video ${change.videoId}: ${from} -> ${to} by user ${change.changedById} at ${new Date().toISOString()}`,
  );
}

const globalForFlags = globalThis as unknown as { safetyFlagObserversReady?: boolean };

if (!globalForFlags.safetyFlagObserversReady) {
  subscribeToFlagChanges(notifySavedMembersOfHighRisk);
  subscribeToFlagChanges(logFlagChange);
  globalForFlags.safetyFlagObserversReady = true;
}
