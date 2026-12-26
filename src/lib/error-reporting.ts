import { randomUUID } from "node:crypto";

import { env } from "./env";

/**
 * Sends server errors to Sentry when SENTRY_DSN is set, over its plain HTTP
 * envelope format. Only the error and where it happened are sent: no addresses,
 * cookies, query strings or form contents, because those can hold health data.
 */
export async function reportError(
  error: unknown,
  where: string,
  dsn: string | undefined = env.sentryDsn,
): Promise<boolean> {
  if (!dsn) return false;
  try {
    const { protocol, host, username: key, pathname } = new URL(dsn);
    const cause = error instanceof Error ? error : new Error(String(error));
    const id = randomUUID().replaceAll("-", "");
    const event = {
      event_id: id,
      timestamp: Date.now() / 1000,
      platform: "node",
      level: "error",
      environment: process.env.NODE_ENV,
      transaction: where,
      exception: { values: [{ type: cause.name, value: cause.message }] },
      extra: { stack: cause.stack },
    };
    const lines = [{ event_id: id, dsn }, { type: "event" }, event];
    const response = await fetch(`${protocol}//${host}/api${pathname}/envelope/`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-sentry-envelope",
        "X-Sentry-Auth": `Sentry sentry_version=7, sentry_client=evergrace/1.0, sentry_key=${key}`,
      },
      body: lines.map((line) => JSON.stringify(line)).join("\n"),
      signal: AbortSignal.timeout(5_000),
    });
    return response.ok;
  } catch (failure) {
    // Reporting a problem must never cause another one.
    console.error("[errors] could not report:", failure);
    return false;
  }
}
