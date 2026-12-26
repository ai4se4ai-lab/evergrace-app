import { expect, it } from "vitest";

import { parseRange } from "./range";

it("MED-4 parses the byte ranges browsers send", () => {
  expect(parseRange(null, 1000)).toBeNull();
  expect(parseRange("bytes=0-", 1000)).toEqual({ start: 0, end: 999 });
  expect(parseRange("bytes=200-299", 1000)).toEqual({ start: 200, end: 299 });
  expect(parseRange("bytes=900-5000", 1000)).toEqual({ start: 900, end: 999 });
  expect(parseRange("bytes=-100", 1000)).toEqual({ start: 900, end: 999 });
  expect(parseRange("bytes=1000-", 1000)).toBe("unsatisfiable");
  expect(parseRange("bytes=5-2", 1000)).toBe("unsatisfiable");
  expect(parseRange("items=0-1", 1000)).toBeNull();
  expect(parseRange("bytes=0-1,5-6", 1000)).toBeNull();
});
