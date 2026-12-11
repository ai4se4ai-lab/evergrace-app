import "server-only";

import { isSignInLocked, SIGN_IN_LOCK_MINUTES } from "./domain";

/**
 * Failed staff sign-ins per email (countermeasure from the Mini-Project 1
 * misuse case). The rule itself is isSignInLocked() in domain.ts.
 *
 * Kept in memory, which is enough for one server. It resets when the server
 * restarts, and several servers would each keep their own count. We can move it 
 * to the database if EverGrace runs more than one instance.
 */

type FailureRecord = { failures: number; lastFailureAt: Date };

const globalForLimit = globalThis as unknown as { signInFailures?: Map<string, FailureRecord> };
const failures = (globalForLimit.signInFailures ??= new Map<string, FailureRecord>());

export function isLocked(email: string, now: Date = new Date()): boolean {
  return isSignInLocked(failures.get(email.toLowerCase()), now);
}

export function recordFailedSignIn(email: string, now: Date = new Date()): void {
  const key = email.toLowerCase();
  const current = failures.get(key);
  // A lock that has run out starts a fresh count.
  const expired =
    current && now.getTime() - current.lastFailureAt.getTime() >= SIGN_IN_LOCK_MINUTES * 60_000;
  const count = current && !expired ? current.failures + 1 : 1;
  failures.set(key, { failures: count, lastFailureAt: now });
}

export function clearFailedSignIns(email: string): void {
  failures.delete(email.toLowerCase());
}
