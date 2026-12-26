/**
 * Brings a database up to date: `npm run setup`, and the `migrate` container.
 *
 *  1. A database made before migrations were used (from the old init.sql or
 *     `prisma db push`) is marked as already having the first migration.
 *  2. Outstanding migrations are applied.
 *  3. An empty catalog gets the demo content, unless SEED=never. SEED=always
 *     restores the demo content every time.
 */
import { execFileSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";

const FIRST_MIGRATION = "20260802165017_init";
const run = (command: string, ...args: string[]) =>
  execFileSync("npx", [command, ...args], { stdio: "inherit" });

async function main() {
  const prisma = new PrismaClient();
  try {
    const [found] = await prisma.$queryRaw<{ tables: boolean; history: boolean }[]>`
      SELECT to_regclass('public."User"') IS NOT NULL AS tables,
             to_regclass('public._prisma_migrations') IS NOT NULL AS history`;
    if (found.tables && !found.history) {
      console.log("Existing database without migration history: recording the first migration.");
      run("prisma", "migrate", "resolve", "--applied", FIRST_MIGRATION);
    }
    run("prisma", "migrate", "deploy");

    const seed = process.env.SEED || "auto";
    if (seed === "always" || (seed === "auto" && (await prisma.category.count()) === 0)) {
      run("tsx", "prisma/seed.ts");
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
