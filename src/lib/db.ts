import { PrismaClient, type Prisma } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

/** Tests provoke errors on purpose; printing them would bury the real ones. */
const LOG = { development: ["warn", "error"], production: ["error"], test: [] } satisfies Record<
  string,
  Prisma.LogLevel[]
>;

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: LOG[process.env.NODE_ENV],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
