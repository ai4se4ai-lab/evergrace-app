import { applyDueChanges } from "./billing/service";
import { prisma } from "./db";
import { reportError } from "./error-reporting";
import { drainOutbox } from "./events/outbox";

const DAY = 86_400_000;

/** Runs `task` forever, waiting `everyMs` after each finish so runs never overlap. */
function loop(name: string, everyMs: number, task: () => Promise<unknown>): void {
  const tick = async () => {
    try {
      await task();
    } catch (error) {
      console.error(`[worker] ${name} failed:`, error);
      await reportError(error, `worker ${name}`);
    }
    setTimeout(tick, everyMs).unref();
  };
  setTimeout(tick, 1_000).unref();
}

/** Every replica may run this: the work itself is claimed or locked in the database. */
export function startWorker(): void {
  const state = globalThis as unknown as { workerStarted?: boolean };
  if (state.workerStarted) return;
  state.workerStarted = true;

  loop("outbox", 3_000, () => drainOutbox());
  loop("media", 3_000, () => drainOutbox({ slow: true, limit: 1 }));
  loop("billing", 60_000, () => applyDueChanges());
  loop("cleanup", 6 * 3_600_000, () => pruneExpired());
}

export async function pruneExpired(now = new Date()) {
  const expired = { expires: { lt: now } };
  const monthAgo = new Date(now.getTime() - 30 * DAY);
  const [sessions, links, staff, events, limits, emailChanges] = await Promise.all([
    prisma.session.deleteMany({ where: expired }),
    prisma.magicLinkToken.deleteMany({ where: expired }),
    prisma.staffToken.deleteMany({ where: expired }),
    prisma.outboxEvent.deleteMany({ where: { status: "DONE", processedAt: { lt: monthAgo } } }),
    prisma.rateLimit.deleteMany({ where: { windowStart: { lt: new Date(now.getTime() - DAY) } } }),
    // Well after both of its links have stopped working.
    prisma.emailChange.deleteMany({ where: { createdAt: { lt: monthAgo } } }),
  ]);
  return {
    sessions: sessions.count,
    magicLinkTokens: links.count,
    staffTokens: staff.count,
    events: events.count,
    rateLimits: limits.count,
    emailChanges: emailChanges.count,
  };
}
