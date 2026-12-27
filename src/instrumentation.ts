import type { Instrumentation } from "next";

/**
 * Runs once when a real server instance boots (`next start` / the standalone
 * `server.js`) — unlike a module-level call in src/lib/env.ts, this is NOT
 * invoked during `next build`'s "Collecting page data" phase, so production
 * env validation no longer breaks the build itself.
 *
 * See https://nextjs.org/docs/app/building-your-application/optimizing/instrumentation
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { env, validateBootEnv } = await import("@/lib/env");
    validateBootEnv({
      nodeEnv: process.env.NODE_ENV,
      databaseUrl: process.env.DATABASE_URL,
      authSecret: env.authSecret,
      cronSecret: env.cronSecret,
    });
    const { startSettingsSync } = await import("@/lib/settings");
    await startSettingsSync();
    if (env.workerEnabled) {
      const { startWorker } = await import("@/lib/worker");
      startWorker();
    }
  }
}

/** Every error thrown while handling a request, in one place. */
export const onRequestError: Instrumentation.onRequestError = async (error, request) => {
  // Written this way round so the import is left out of the edge bundle.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { reportError } = await import("@/lib/error-reporting");
    // The path only: a sign-in link carries its token in the query string.
    await reportError(error, `${request.method} ${request.path.split("?")[0]}`);
  }
};
