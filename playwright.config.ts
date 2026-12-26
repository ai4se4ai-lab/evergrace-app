import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end suites, run against a whole running stack:
 *
 *   docker compose up -d --build --wait
 *   npx playwright install chrome
 *   npm run test:e2e            (npm run test:smoke for the quick check)
 *
 *   E2E_BASE_URL     the app      (http://localhost:3000)
 *   E2E_MAIL_URL     its mailbox  (http://localhost:8025)
 *   E2E_BROWSER      path of a Chromium with H.264, where Chrome is not available
 *
 * Chrome rather than Playwright's Chromium, which cannot play H.264 video.
 */
const executablePath = process.env.E2E_BROWSER;

export default defineConfig({
  testDir: "./e2e",
  // Staff specs change shared demo content, so they must not race each other.
  fullyParallel: false,
  workers: 1,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }], ["github"]] : "list",
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    actionTimeout: 15_000,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chrome",
      use: {
        ...devices["Desktop Chrome"],
        ...(executablePath ? { launchOptions: { executablePath, args: ["--no-sandbox"] } } : { channel: "chrome" }),
      },
    },
  ],
});
