import { expect, it } from "vitest";

import { containing } from "./utils";

it("searches for % _ and \\ as typed", () => {
  expect(containing("a_b%c\\d").contains).toBe("a\\_b\\%c\\\\d");
  expect(containing("Betty").contains).toBe("Betty");
});
