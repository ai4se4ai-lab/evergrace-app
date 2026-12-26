export const MAX_ATTEMPTS = 6;

/** 5s, 25s, ~2m, ~10m, ~52m, then an hour. */
export function retryDelayMs(attempt: number): number {
  return Math.min(5_000 * 5 ** (attempt - 1), 3_600_000);
}
