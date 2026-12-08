/**
 * Request limits for magic-link sign-in emails.
 *
 * The decision is a pure function of the times a link was already issued for
 * an address, so it can be tested without a database. `issueMagicLink` in
 * `auth.ts` supplies those times from the `MagicLinkToken` table inside a
 * transaction that locks the address, so concurrent requests cannot all pass
 * the check before any of them is recorded.
 */

export type RatePolicy = {
  /** Minimum seconds between two accepted requests for the same address. */
  cooldownSeconds: number;
  /** Length of the rolling window, in seconds. */
  windowSeconds: number;
  /** Most requests accepted for one address within the window. */
  maxPerWindow: number;
};

export const MAGIC_LINK_RATE_POLICY: RatePolicy = {
  cooldownSeconds: 60,
  windowSeconds: 15 * 60,
  maxPerWindow: 3,
};

export type RateDecision = { allowed: true } | { allowed: false; retryAfterSeconds: number };

/**
 * Decides whether another link may be issued for an address.
 *
 * @param issuedAt  Times links were already issued for this address (any order).
 * @param now       The current time.
 */
export function decideMagicLinkRate(
  issuedAt: readonly Date[],
  now: Date,
  policy: RatePolicy = MAGIC_LINK_RATE_POLICY,
): RateDecision {
  const nowMs = now.getTime();
  const windowMs = policy.windowSeconds * 1000;
  const cooldownMs = policy.cooldownSeconds * 1000;

  // Only requests still inside the rolling window count. A time slightly in the
  // future (clock skew between app servers) is treated as "now".
  const recent = issuedAt
    .map((time) => Math.min(time.getTime(), nowMs))
    .filter((time) => nowMs - time < windowMs)
    .sort((a, b) => a - b);

  if (recent.length === 0) return { allowed: true };

  let waitMs = 0;

  // Cooldown: measured from the most recent accepted request.
  const last = recent[recent.length - 1];
  waitMs = Math.max(waitMs, last + cooldownMs - nowMs);

  // Quota: once the window is full, enough of the oldest requests must expire
  // for the count to drop below the limit.
  if (recent.length >= policy.maxPerWindow) {
    const blocking = recent[recent.length - policy.maxPerWindow];
    waitMs = Math.max(waitMs, blocking + windowMs - nowMs);
  }

  if (waitMs <= 0) return { allowed: true };
  return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil(waitMs / 1000)) };
}

/** Thrown when an address has requested too many sign-in links. */
export class MagicLinkRateLimitError extends Error {
  constructor(readonly retryAfterSeconds: number) {
    super(rateLimitMessage(retryAfterSeconds));
    this.name = "MagicLinkRateLimitError";
  }
}

/**
 * The text shown to the visitor. It depends only on the wait time, never on
 * whether the address belongs to an account, so it reveals nothing about who
 * is registered.
 */
export function rateLimitMessage(retryAfterSeconds: number): string {
  const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
  return `Too many sign-in requests. Please wait about ${minutes} ${
    minutes === 1 ? "minute" : "minutes"
  } before trying again.`;
}
