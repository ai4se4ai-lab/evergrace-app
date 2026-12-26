import { Prisma } from "@prisma/client";

import { prisma } from "../db";
import { MAX_ATTEMPTS, retryDelayMs } from "./backoff";
import { subscribers } from "./subscribers";
import type { DomainEvent, EventType } from "./types";

type Db = Prisma.TransactionClient;

/**
 * Publisher. Pass the transaction that makes the change being announced: the
 * event then exists if and only if the change does.
 */
export async function publish(tx: Db, event: DomainEvent): Promise<string> {
  const { type, ...payload } = event;
  const row = await tx.outboxEvent.create({ data: { type, payload } });
  return row.id;
}

type ClaimedRow = { id: string; type: string; payload: Prisma.JsonObject; attempts: number };

/** Transcoding can take a long time and must not hold up messages. */
const SLOW_TYPES: EventType[] = ["VIDEO_UPLOADED"];

/**
 * Takes events for this process. `SKIP LOCKED` keeps replicas from taking the
 * same one; pushing `availableAt` forward is a lease, so events held by a
 * process that dies are picked up again.
 */
async function claim(where: Prisma.Sql, limit: number): Promise<ClaimedRow[]> {
  return prisma.$queryRaw<ClaimedRow[]>(Prisma.sql`
    UPDATE "OutboxEvent" SET
      "attempts" = "attempts" + 1,
      "availableAt" = (now() AT TIME ZONE 'utc') +
        CASE WHEN "type" = 'VIDEO_UPLOADED' THEN interval '2 hours' ELSE interval '2 minutes' END
    WHERE "id" IN (
      SELECT "id" FROM "OutboxEvent"
      WHERE "status" = 'PENDING' AND "availableAt" <= (now() AT TIME ZONE 'utc') AND ${where}
      ORDER BY "createdAt" LIMIT ${limit} FOR UPDATE SKIP LOCKED
    )
    RETURNING "id", "type", "payload", "attempts"`);
}

/** Runs every subscriber that has not finished this event yet. */
async function deliver(row: ClaimedRow): Promise<Record<string, number>> {
  const event = { type: row.type, ...row.payload } as unknown as DomainEvent;
  const finished = await prisma.eventDelivery.findMany({ where: { eventId: row.id } });
  const results: Record<string, number> = Object.fromEntries(
    finished.map((delivery) => [delivery.subscriber, delivery.result]),
  );
  const errors: string[] = [];

  for (const subscriber of subscribers) {
    if (!subscriber.handles.includes(event.type) || subscriber.name in results) continue;
    try {
      const result = await subscriber.handle({ id: row.id, event });
      await prisma.eventDelivery.create({
        data: { eventId: row.id, subscriber: subscriber.name, result },
      });
      results[subscriber.name] = result;
    } catch (error) {
      // One subscriber failing must not stop the others.
      errors.push(`${subscriber.name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  if (errors.length === 0) {
    await prisma.outboxEvent.update({
      where: { id: row.id },
      data: { status: "DONE", processedAt: new Date(), lastError: null },
    });
  } else {
    const dead = row.attempts >= MAX_ATTEMPTS;
    console.error(`[events] ${row.type} ${row.id} attempt ${row.attempts}: ${errors.join("; ")}`);
    await prisma.outboxEvent.update({
      where: { id: row.id },
      data: {
        status: dead ? "DEAD" : "PENDING",
        availableAt: new Date(Date.now() + retryDelayMs(row.attempts)),
        lastError: errors.join("; ").slice(0, 1000),
      },
    });
  }
  return results;
}

/**
 * Delivers one event now, so the person who caused it can be told the outcome.
 * If this process dies first, the poller delivers it instead.
 */
export async function dispatchNow(eventId: string): Promise<Record<string, number>> {
  const [row] = await claim(Prisma.sql`"id" = ${eventId}`, 1);
  return row ? deliver(row) : {};
}

export async function drainOutbox({ slow = false, limit = 25 } = {}): Promise<number> {
  const types = Prisma.join(SLOW_TYPES);
  const rows = await claim(slow ? Prisma.sql`"type" IN (${types})` : Prisma.sql`"type" NOT IN (${types})`, limit);
  for (const row of rows) await deliver(row);
  return rows.length;
}

/** Gives a dead event another full set of attempts. */
export async function retryEvent(eventId: string): Promise<boolean> {
  const { count } = await prisma.outboxEvent.updateMany({
    where: { id: eventId, status: "DEAD" },
    data: { status: "PENDING", attempts: 0, availableAt: new Date() },
  });
  if (count > 0) await dispatchNow(eventId);
  return count > 0;
}
