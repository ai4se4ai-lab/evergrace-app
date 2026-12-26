import type { TestProject } from "vitest/node";

import { onServer, PREFIX, recreate, run, urlFor } from "./server";

/** Migrates one template database; each test file then gets a copy of it. */
export default async function setup(project: TestProject) {
  const template = `${PREFIX}template_${project.name}`;
  try {
    await onServer(async () => undefined);
  } catch (error) {
    throw new Error(`No PostgreSQL for the tests. Start it with: npm run services\n${String(error)}`);
  }
  await recreate(template);
  run("prisma", ["migrate", "deploy"], { DATABASE_URL: urlFor(template) });

  return async () => {
    await onServer(async (client) => {
      const { rows } = await client.query(
        `SELECT datname FROM pg_database WHERE datname LIKE '${PREFIX}${project.name}_%' OR datname = $1`,
        [template],
      );
      for (const { datname } of rows) await client.query(`DROP DATABASE "${datname}" WITH (FORCE)`);
    });
  };
}
