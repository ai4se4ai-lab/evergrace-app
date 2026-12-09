import type { RiskLevel } from "./domain";

/**
 * Observer pattern for the safety flag
 *
 * Java -> TypeScript:
 * - FlagObserver interface   -> the FlagObserver function type below
 * - SafetyFlag.attach()      -> subscribeToFlagChanges() (returns detach)
 * - SafetyFlag.notifyObservers() -> publishFlagChange()
 *
 * A Prisma row has no methods, so the observer list lives in this module
 * instead of on the flag. This file knows nothing about notifications, the
 * database or the UI, so it can be unit-tested on its own.
 */

export type FlagChange = {
  videoId: string;
  /** Level before the change, or null if the video had no flag. */
  previousLevel: RiskLevel | null;
  /** Level after the change, or null when the flag was cleared. */
  newLevel: RiskLevel | null;
  note: string;
  changedById: string;
};

export type FlagObserver = (change: FlagChange) => Promise<void> | void;

// Kept on globalThis so a dev-server hot reload does not lose the list
// (same idea as the Prisma client in db.ts).
const globalForFlags = globalThis as unknown as { safetyFlagObservers?: Set<FlagObserver> };
const observers = (globalForFlags.safetyFlagObservers ??= new Set<FlagObserver>());

/** Adds an observer. Call the returned function to remove it again. */
export function subscribeToFlagChanges(observer: FlagObserver): () => void {
  observers.add(observer);
  return () => {
    observers.delete(observer);
  };
}

/**
 * Tells every observer about a change. Each observer runs on its own: if one
 * fails, the error is logged and the others still run. The flag is already
 * saved by then, so a failed notification never undoes a safety change.
 */
export async function publishFlagChange(change: FlagChange): Promise<void> {
  for (const observer of [...observers]) {
    try {
      await observer(change);
    } catch (error) {
      console.error("[safety-flag] observer failed", error);
    }
  }
}
