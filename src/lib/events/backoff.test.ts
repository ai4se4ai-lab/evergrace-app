import { expect, it } from "vitest";

import { MAX_ATTEMPTS, retryDelayMs } from "./backoff";

it("NOT-7 waits longer after each failure, up to a ceiling", () => {
  const delays = Array.from({ length: MAX_ATTEMPTS }, (_, i) => retryDelayMs(i + 1));
  expect(delays[0]).toBe(5_000);
  for (let i = 1; i < delays.length; i += 1) expect(delays[i]).toBeGreaterThanOrEqual(delays[i - 1]);
  expect(retryDelayMs(50)).toBe(3_600_000);
});
