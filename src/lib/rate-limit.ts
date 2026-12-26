import { createHash } from "node:crypto";
import { headers } from "next/headers";

import { prisma } from "./db";

/** Keys may contain addresses, so only a digest is stored. */
const digest = (key: string) => createHash("sha256").update(key).digest("hex");

/**
 * Counts one attempt in a fixed window and says whether it is within the limit.
 * In the database, so the limit holds across instances and restarts.
 */
export async function withinLimit(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  const cutoff = new Date(Date.now() - windowSeconds * 1000);
  const now = new Date();
  const [row] = await prisma.$queryRaw<{ count: number }[]>`
    INSERT INTO "RateLimit" ("key", "count", "windowStart") VALUES (${digest(key)}, 1, ${now})
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimit"."windowStart" < ${cutoff} THEN 1 ELSE "RateLimit"."count" + 1 END,
      "windowStart" = CASE WHEN "RateLimit"."windowStart" < ${cutoff} THEN ${now} ELSE "RateLimit"."windowStart" END
    RETURNING "count"`;
  return row.count <= limit;
}

/** Whether a limit is already used up, without counting an attempt. */
export async function isLimited(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  const row = await prisma.rateLimit.findUnique({ where: { key: digest(key) } });
  return Boolean(
    row && row.count >= limit && row.windowStart > new Date(Date.now() - windowSeconds * 1000),
  );
}

export async function clientIp(): Promise<string> {
  const store = await headers();
  return store.get("x-forwarded-for")?.split(",")[0].trim() || store.get("x-real-ip") || "unknown";
}
