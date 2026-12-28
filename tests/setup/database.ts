import { AsyncLocalStorage } from "node:async_hooks";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, expect, vi } from "vitest";

import { PREFIX, recreate, urlFor } from "./server";

/** Runs before each test file is loaded, so the app's own modules see this. */
const project = expect.getState().testPath?.includes(`${path.sep}db${path.sep}`) ? "db" : "integration";
const database = `${PREFIX}${project}_${process.pid}`;
await recreate(database, `${PREFIX}template_${project}`);

const mediaRoot = mkdtempSync(path.join(tmpdir(), "evergrace-media-"));
Object.assign(process.env, {
  DATABASE_URL: urlFor(database),
  MEDIA_ROOT: mediaRoot,
  APP_URL: "http://localhost:3000",
  AUTH_SECRET: "test-secret",
  CRON_SECRET: "test-cron-secret",
  BILLING_TEST_MODE: "true",
});
// A developer's .env must not reach real services from a test. Blank rather than
// deleted: Prisma loads .env by itself, and fills in whatever is not there.
for (const line of readFileSync(".env.example", "utf8").split("\n")) {
  const name = /^((?:SMTP|STRIPE|MUX|SENTRY|FEEDBACK|GITHUB)_\w+)=/.exec(line)?.[1];
  if (name) process.env[name] = "";
}
for (const name of Object.keys(process.env)) {
  if (/^(SMTP|STRIPE|MUX|SENTRY|FEEDBACK)_/.test(name)) process.env[name] = "";
}

/** What a request carries, for code that reads next/headers. */
type RequestState = { cookies: Map<string, string>; headers: Headers };
const state: RequestState = { cookies: new Map(), headers: new Headers() };
/** Lets two people act at the same moment; see `actingAs` in fixtures.ts. */
const identities = new AsyncLocalStorage<RequestState>();
const current = () => identities.getStore() ?? state;
Object.assign(globalThis, { testRequest: state, testIdentities: identities });

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      current().cookies.has(name) ? { name, value: current().cookies.get(name) } : undefined,
    set: (name: string, value: string) => void current().cookies.set(name, value),
    delete: (name: string) => void current().cookies.delete(name),
  }),
  headers: async () => current().headers,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));

afterAll(async () => {
  const { prisma } = await import("@/lib/db");
  await prisma.$disconnect();
  rmSync(mediaRoot, { recursive: true, force: true });
});
