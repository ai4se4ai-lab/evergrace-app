import { execFileSync } from "node:child_process";
import { Client } from "pg";

/** A PostgreSQL server that tests may create and drop databases on. */
export const SERVER_URL =
  process.env.TEST_DATABASE_URL ?? "postgresql://evergrace:evergrace@localhost:55432/evergrace";

/** Everything the tests create starts with this, and nothing else is touched. */
export const PREFIX = "evergrace_test_";

export function urlFor(database: string): string {
  const url = new URL(SERVER_URL);
  url.pathname = `/${database}`;
  return url.toString();
}

export async function onServer<T>(work: (client: Client) => Promise<T>, database?: string): Promise<T> {
  const client = new Client({ connectionString: database ? urlFor(database) : SERVER_URL });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

export async function recreate(database: string, template?: string): Promise<void> {
  if (!database.startsWith(PREFIX)) throw new Error(`Refusing to drop ${database}.`);
  await onServer(async (client) => {
    await client.query(`DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`);
    await client.query(`CREATE DATABASE "${database}"${template ? ` TEMPLATE "${template}"` : ""}`);
  });
}

export function run(command: string, args: string[], env: Record<string, string>): string {
  try {
    return execFileSync("npx", [command, ...args], {
      env: { ...process.env, ...env },
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (error) {
    const { stdout, stderr } = error as { stdout: string; stderr: string };
    throw new Error(`${command} ${args.join(" ")} failed:\n${stdout}\n${stderr}`);
  }
}
