import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/**
 * Four suites, from fastest to slowest (docs/TESTING.md):
 *
 *   unit         pure functions, beside the code they test
 *   component    React components in a simulated browser
 *   db           migrations, constraints and seed against PostgreSQL
 *   integration  Server Actions and API routes against PostgreSQL
 *
 * The last two need `npm run services`. Every test file gets its own database,
 * copied from a migrated template, so files run in parallel without interfering.
 */
const alias = {
  "@": at("./src"),
  // Only guards bundling; it throws when imported outside a React server build.
  "server-only": at("./tests/setup/empty.ts"),
};
const database = {
  pool: "forks" as const,
  globalSetup: ["./tests/setup/global.ts"],
  setupFiles: ["./tests/setup/database.ts"],
  testTimeout: 30_000,
  hookTimeout: 60_000,
};

export default defineConfig({
  resolve: { alias },
  test: {
    // Enough to be quick without starving PostgreSQL or a laptop.
    maxWorkers: 4,
    minWorkers: 1,
    coverage: {
      include: ["src/lib/**", "src/actions/**", "src/app/api/**"],
      exclude: ["**/*.test.ts", "**/types.ts"],
      reporter: ["text-summary", "html", "lcov"],
    },
    projects: [
      { extends: true, esbuild: { jsx: "automatic" }, test: { name: "unit", environment: "node", include: ["src/**/*.test.ts"] } },
      {
        extends: true,
        esbuild: { jsx: "automatic" },
        test: {
          name: "component",
          environment: "jsdom",
          include: ["tests/component/**/*.test.tsx"],
          setupFiles: ["./tests/setup/component.ts"],
        },
      },
      { extends: true, test: { name: "db", include: ["tests/db/**/*.test.ts"], ...database } },
      {
        extends: true,
        test: { name: "integration", include: ["tests/integration/**/*.test.ts"], ...database },
      },
    ],
  },
});
