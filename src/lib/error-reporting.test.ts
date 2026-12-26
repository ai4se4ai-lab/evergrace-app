import { afterEach, expect, it, vi } from "vitest";

import { reportError } from "./error-reporting";

afterEach(() => vi.restoreAllMocks());

it("sends the error to the project named in the DSN, without its query string", async () => {
  const fetched = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}"));
  expect(await reportError(new TypeError("boom"), "GET /library", "https://key1@o1.example.com/42")).toBe(true);
  const [url, init] = fetched.mock.calls[0];
  expect(url).toBe("https://o1.example.com/api/42/envelope/");
  expect(new Headers(init!.headers).get("x-sentry-auth")).toContain("sentry_key=key1");
  const [, item, event] = String(init!.body).split("\n").map((line) => JSON.parse(line));
  expect(item.type).toBe("event");
  expect(event).toMatchObject({ transaction: "GET /library", exception: { values: [{ type: "TypeError", value: "boom" }] } });
});

it("does nothing without a DSN, and never throws", async () => {
  const fetched = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  expect(await reportError(new Error("x"), "y", undefined)).toBe(false);
  expect(fetched).not.toHaveBeenCalled();
  expect(await reportError(new Error("x"), "y", "https://k@h.example/1")).toBe(false);
  expect(await reportError(new Error("x"), "y", "not a url")).toBe(false);
});
