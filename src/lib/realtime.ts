import { Client } from "pg";

import { prisma } from "./db";

/**
 * Live updates between app instances, over PostgreSQL LISTEN/NOTIFY. Messages
 * only say "member X has something new"; the browser then fetches it through
 * the normal, authorised endpoint, so nothing private travels here.
 */

const CHANNEL = "evergrace_members";
// NOTIFY payloads are limited to 8000 bytes; a cuid is 25 characters.
const IDS_PER_MESSAGE = 200;
const RECONNECT_MS = 3_000;

type Hub = { listeners: Map<string, Set<() => void>>; started: boolean };
const globalForHub = globalThis as unknown as { memberHub?: Hub };
const hub: Hub = (globalForHub.memberHub ??= { listeners: new Map(), started: false });

export async function announceToMembers(userIds: string[]): Promise<void> {
  for (let i = 0; i < userIds.length; i += IDS_PER_MESSAGE) {
    const message = JSON.stringify(userIds.slice(i, i + IDS_PER_MESSAGE));
    await prisma.$executeRaw`SELECT pg_notify(${CHANNEL}, ${message})`;
  }
}

async function connect(): Promise<void> {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  let retrying = false;
  const retry = () => {
    if (retrying) return;
    retrying = true;
    client.end().catch(() => undefined);
    setTimeout(() => void connect(), RECONNECT_MS).unref();
  };
  client.on("error", retry);
  client.on("end", retry);
  client.on("notification", ({ payload }) => {
    if (!payload) return;
    for (const userId of JSON.parse(payload) as string[]) {
      hub.listeners.get(userId)?.forEach((listener) => listener());
    }
  });
  try {
    await client.connect();
    await client.query(`LISTEN ${CHANNEL}`);
  } catch {
    retry();
  }
}

/** Calls `listener` whenever this member has something new. Returns a stop function. */
export function onMemberUpdate(userId: string, listener: () => void): () => void {
  if (!hub.started) {
    hub.started = true;
    void connect();
  }
  const set = hub.listeners.get(userId) ?? new Set();
  set.add(listener);
  hub.listeners.set(userId, set);
  return () => {
    set.delete(listener);
    if (set.size === 0) hub.listeners.delete(userId);
  };
}
