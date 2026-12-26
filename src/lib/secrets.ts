import { createHmac, timingSafeEqual } from "node:crypto";

/** Constant-time comparison for tokens and shared secrets. */
export function secretsMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

const FRESHNESS_SECONDS = 300;

/**
 * Verifies the `t=<unix>,v1=<hmac>` header that Stripe and Mux both use. The
 * timestamp is inside the signature, so checking its age stops replays. A
 * header may hold several v1 values while a secret is being rotated.
 */
export function verifyWebhook(
  payload: string,
  header: string | null,
  secret: string,
  now: number = Date.now(),
): boolean {
  if (!header) return false;
  const parts = header.split(",").map((piece) => piece.trim().split("=", 2));
  const timestamp = parts.find(([key]) => key === "t")?.[1];
  if (!timestamp || !/^\d+$/.test(timestamp)) return false;
  if (Math.abs(now / 1000 - Number(timestamp)) > FRESHNESS_SECONDS) return false;

  const expected = createHmac("sha256", secret).update(`${timestamp}.${payload}`).digest("hex");
  return parts.some(([key, value]) => key === "v1" && value && secretsMatch(value, expected));
}
