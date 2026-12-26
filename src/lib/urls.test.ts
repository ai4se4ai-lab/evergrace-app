import { describe, expect, it } from "vitest";

import { safePath, withQuery } from "./urls";

describe("AUT-2 only same-site paths are followed", () => {
  it.each(["/library/tai-chi", "/library?focus=Balance&stance=SEATED", "/account#plan"])(
    "keeps %s",
    (path) => expect(safePath(path)).toBe(path),
  );
  it.each([
    "//evil.example",
    "/\\evil.example",
    "https://evil.example",
    "javascript:alert(1)",
    "/\t/evil.example",
    "",
    null,
    undefined,
  ])("refuses %s", (path) => expect(safePath(path)).toBeNull());
});

it("adds a parameter whether or not the path has a query", () => {
  expect(withQuery("/a", { upgraded: "1" })).toBe("/a?upgraded=1");
  expect(withQuery("/a?b=2", { upgraded: "1" })).toBe("/a?b=2&upgraded=1");
});

describe("AUT-2 paths that only become another site once tidied up", () => {
  it.each(["/.//evil.example", "/x/..//evil.example", "/%2e//evil.example", "/./\\evil.example", "/x/../\\evil.example"])("%s", (path) => {
    expect(safePath(path)).toBeNull();
  });
});
