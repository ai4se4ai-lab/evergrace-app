import { expect, test } from "@playwright/test";

/** Seconds, not minutes: is this deployment alive? Changes nothing. */
test.describe("smoke", { tag: "@smoke" }, () => {
  test("the app and its database answer", async ({ request }) => {
    const response = await request.get("/api/health");
    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });

  for (const [path, heading] of [
    ["/", "Move with confidence"],
    ["/library", "Video Library"],
    ["/about", "Martial arts that meet"],
    ["/blog", "Stories, tips"],
    ["/login", "Welcome back"],
    ["/onboarding", "safe starting point"],
    ["/admin/login", "Admin sign-in"],
  ]) {
    test(`${path} renders without errors`, async ({ page }) => {
      const problems: string[] = [];
      page.on("pageerror", (error) => problems.push(error.message));
      page.on("console", (message) => message.type() === "error" && problems.push(message.text()));
      const response = await page.goto(path);
      expect(response?.status()).toBe(200);
      await expect(page.getByRole("heading", { level: 1 })).toContainText(heading);
      expect(problems).toEqual([]);
    });
  }

  test("a video file can be fetched in parts, and private areas are closed", async ({ page, request }) => {
    await page.goto("/library/seated-balance-and-breathing");
    const source = await page.locator("video").getAttribute("src");
    const part = await request.get(source!, { headers: { Range: "bytes=0-99" } });
    expect([part.status(), (await part.body()).length]).toEqual([206, 100]);

    expect((await request.get("/api/admin/export/members")).status()).toBe(403);
    expect((await request.get("/api/account/export")).status()).toBe(401);
    expect((await request.post("/api/cron/recompute-status")).status()).toBe(401);
  });

  test("security headers are set", async ({ request }) => {
    const headers = (await request.get("/")).headers();
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["x-content-type-options"]).toBe("nosniff");
  });
});
