import path from "node:path";
import { expect, test, type Browser, type Page } from "@playwright/test";

import { SESSION_COOKIE } from "../src/lib/session-cookie";
import { RUN, signInMember, signInStaff } from "./support";

/**
 * The seeded test accounts, one per plan, against everything the site offers.
 * What each may open is written out here, not computed, so that a mistake in
 * the access rules cannot also be a mistake in the test.
 */

const FREE = [
  "Seated Balance & Breathing", "Soft Hands: Gentle Joint Mobility", "Three Calm Breaths",
  "Getting Up From the Floor",
];
const MEMBERS = [
  "Standing Tall: Wall-Supported Stances", "Qigong Morning Flow", "Steady on the Stairs",
  "Loosen Hips & Knees",
];
const PREMIUM = [
  "Tai Chi Weight Shifts", "How to Fall Safely", "The Eight Silken Breaths",
  "Spiral Mobility Masterclass",
];
const EARLY = "Walking Like Water"; // For Members, but Premium has it first.
const ALL = [...FREE, ...MEMBERS, ...PREMIUM, EARLY];
const DRAFT = "evening-wind-down";

const ADMIN_PAGES = [
  "reports", "videos", "videos/upload", "videos/levels", "users", "content/blog",
  "content/categories", "content/masters", "content/team", "announcements", "staff", "activity",
  "settings",
];

/** What the browser sends when it already shows a page of the admin console. */
const INSIDE_ADMIN = encodeURIComponent(
  JSON.stringify(["", { children: ["admin", { children: ["elsewhere", { children: ["__PAGE__", {}] }] }] }, null, null, true]),
);

type Who = {
  name: string;
  signIn: (page: Page) => Promise<unknown>;
  opens: string[];
  follows: boolean;
  /** The buttons in the plan window, and what the account page lists as paid. */
  plan?: { label: string; choices: string[]; paid: string | null };
};

type Cookies = Awaited<ReturnType<ReturnType<Page["context"]>["cookies"]>>;
const sessions = new Map<string, Cookies>();

/** Signs in with an emailed link once per run; only a few are sent in 15 minutes. */
const member = (plan: string) => async (page: Page) => {
  const known = sessions.get(plan);
  if (known) return page.context().addCookies(known);
  await signInMember(page, `${plan}@evergrace.example`);
  await expect(page).toHaveURL(/\/dashboard/);
  sessions.set(plan, await page.context().cookies());
};

const PEOPLE: Who[] = [
  { name: "a visitor", signIn: async () => {}, opens: FREE, follows: false },
  {
    name: "Basic", signIn: member("basic"), opens: FREE, follows: false,
    plan: { label: "Basic", choices: ["Upgrade to Member", "Upgrade to Premium"], paid: null },
  },
  {
    name: "Member", signIn: member("member"), opens: [...FREE, ...MEMBERS], follows: true,
    plan: { label: "Member", choices: ["Switch to Basic", "Upgrade to Premium"], paid: "$9.00" },
  },
  {
    name: "Premium", signIn: member("premium"), opens: ALL, follows: true,
    plan: { label: "Premium", choices: ["Switch to Basic", "Switch to Member"], paid: "$19.00" },
  },
  { name: "the admin", signIn: signInStaff, opens: ALL, follows: true },
];

type Video = { id: string; href: string; stream: string };
const catalogue = new Map<string, Video>();

const card = (page: Page, title: string) =>
  page.getByRole("article").filter({ has: page.getByRole("heading", { name: title, exact: true }) });
const open = async (browser: Browser) => (await browser.newContext()).newPage();

/** Staff can open every video, so they supply the addresses the others then try. */
test.beforeAll(async ({ browser }) => {
  test.setTimeout(90_000);
  const page = await open(browser);
  await signInStaff(page);
  for (const title of ALL) {
    await page.goto(`/library?q=${encodeURIComponent(title)}`);
    const href = (await card(page, title).getByRole("link", { name: title, exact: true }).getAttribute("href"))!;
    await page.goto(href);
    const stream = (await page.locator("video").getAttribute("src"))!;
    catalogue.set(title, { href, stream, id: stream.match(/videos\/([^/]+)\/stream/)![1] });
  }
  await page.context().close();
});

for (const who of PEOPLE) {
  const visitor = who.name === "a visitor";
  const staff = who.name === "the admin";

  test(`${who.name} opens exactly the right videos`, async ({ page }) => {
    test.slow();
    await who.signIn(page);

    for (const title of ALL) {
      await test.step(title, async () => {
        const { id, href, stream } = catalogue.get(title)!;
        const allowed = who.opens.includes(title);

        await page.goto(`/library?q=${encodeURIComponent(title)}`);
        const locked = card(page, title).getByText(/Upgrade to watch|Opens for you/);
        await expect(card(page, title)).toBeVisible();
        await expect(locked).toHaveCount(allowed ? 0 : 1);

        await page.goto(href);
        await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
        await expect(page.getByRole("button", { name: "Play", exact: true })).toHaveCount(allowed ? 1 : 0);
        await expect(page.locator("video")).toHaveCount(allowed ? 1 : 0);
        if (!allowed) {
          const way = visitor
            ? page.getByRole("main").getByRole("link", { name: "Log in" }).first()
            : page.getByRole("button", { name: "See plans" });
          await expect(way).toBeVisible();
          expect(await page.content()).not.toContain(stream);
        }

        // The rule holds for someone who skips the page and calls the server.
        const media = await page.request.get(stream, { headers: { range: "bytes=0-99" } });
        expect(media.status(), "stream").toBe(allowed ? 206 : 403);
        const progress = await page.request.post("/api/progress", { data: { videoId: id, played: 0, position: 0 } });
        expect(progress.status(), "progress").toBe(visitor ? 401 : allowed ? 200 : 403);
      });
    }
    expect((await page.goto(`/library/${DRAFT}`))!.status(), "draft").toBe(staff ? 200 : 404);
  });

  test(`${who.name} can play a video of every kind included`, async ({ page }) => {
    await who.signIn(page);
    for (const shelf of [FREE, MEMBERS, PREMIUM]) {
      const title = shelf.find((name) => who.opens.includes(name));
      if (!title) continue;
      await page.goto(catalogue.get(title)!.href);
      const again = page.getByRole("button", { name: "Start from the beginning" });
      if (await again.isVisible()) await again.click();
      await page.getByRole("button", { name: "Play", exact: true }).click();
      const video = page.locator("video");
      const at = () => video.evaluate((element: HTMLVideoElement) => element.currentTime);
      const before = await at();
      await expect.poll(at, { message: title, timeout: 15_000 }).toBeGreaterThan(before + 1);
      await page.getByRole("button", { name: "Pause" }).click();
    }
  });

  test(`${who.name} reaches only the right pages`, async ({ page }) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => {
      // How Safari reports a request cut short by going to the next page.
      if (!/due to access control checks/.test(error.message)) problems.push(`${page.url()}: ${error.message}`);
    });
    await who.signIn(page);

    for (const name of ADMIN_PAGES) {
      await page.goto(`/admin/${name}`);
      const landed = new URL(page.url()).pathname;
      expect(landed, name).toBe(staff ? `/admin/${name}` : visitor ? "/admin/login" : "/dashboard");
    }
    // Moving between pages, the browser asks for the page without its layout, so
    // a check that is only in the layout is skipped. Anyone can send this.
    if (visitor) await page.context().addCookies([{ name: SESSION_COOKIE, value: "made-up", url: page.url() }]);
    for (const name of ADMIN_PAGES) {
      const response = await page.request.get(`/admin/${name}`, {
        headers: { rsc: "1", "next-router-state-tree": INSIDE_ADMIN }, maxRedirects: 0,
      });
      const sentAway = response.status() === 307 || (await response.text()).includes("NEXT_REDIRECT");
      expect(sentAway, `${name}, without its layout`).toBe(!staff);
    }
    await page.context().clearCookies(visitor ? {} : { name: "none" });
    for (const report of ["progress", "members", "videos"]) {
      const response = await page.request.get(`/api/admin/export/${report}?format=csv`);
      expect(response.ok(), report).toBe(staff);
    }
    const upload = await page.request.put("/api/admin/uploads/video", {
      headers: { "content-type": "text/plain" }, data: "x",
    });
    expect(upload.status()).toBe(staff ? 415 : 403);

    for (const own of ["/dashboard", "/account", "/notifications"]) {
      await page.goto(own);
      const landed = new URL(page.url()).pathname;
      const home = staff && own === "/account" ? "/admin/account" : own;
      expect(landed, own).toBe(visitor ? "/login" : home);
    }
    expect(problems).toEqual([]);
  });

  if (!who.plan) continue;
  const { label, choices, paid } = who.plan;

  test(`${who.name}: plan, payments, following and saving`, async ({ page }) => {
    await who.signIn(page);

    await page.goto("/account");
    const payments = page.getByRole("region", { name: "Payments" });
    if (paid) await expect(payments.getByRole("cell", { name: paid }).first()).toBeVisible();
    else await expect(payments).toHaveCount(0);
    await expect(page.getByText(/Renews on/)).toHaveCount(paid ? 1 : 0);
    await page.getByRole("button", { name: /Manage \/ upgrade plan/ }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("button", { name: /^(Upgrade|Switch) to/ })).toHaveText(choices);
    await expect(dialog.getByRole("button", { name: "Your current plan" })).toBeDisabled();
    await page.keyboard.press("Escape");
    const download = await page.request.get("/api/account/export");
    expect(await download.text()).toContain(`${label.toLowerCase()}@evergrace.example`);

    await page.goto("/dashboard");
    const chips = page.locator("button[aria-pressed]");
    for (const name of [/Breathing/, /Master Ken Ryu/, /Level 0 — Foundations/]) {
      const chip = chips.filter({ hasText: name });
      if (!who.follows) {
        await expect(chip).toBeDisabled();
        continue;
      }
      const was = await chip.getAttribute("aria-pressed");
      for (const now of [was === "true" ? "false" : "true", was!]) {
        const done = page.waitForResponse((r) => r.request().method() === "POST");
        await chip.click();
        await done;
        await page.waitForLoadState("networkidle"); // The page refreshes itself after saving.
        await page.reload();
        await expect(chip).toHaveAttribute("aria-pressed", now);
      }
    }

    // Saving and lesson ticks are for everyone with an account.
    await page.goto(catalogue.get(FREE[0])!.href);
    for (const button of [/Sitting tall/, /Favou?rite/]) {
      const toggle = page.locator("main button[aria-pressed]").filter({ hasText: button });
      const was = await toggle.getAttribute("aria-pressed");
      for (const now of [was === "true" ? "false" : "true", was!]) {
        const done = page.waitForResponse((r) => r.request().method() === "POST");
        await toggle.click();
        await done;
        await page.waitForLoadState("networkidle"); // The page refreshes itself after saving.
        await page.reload();
        await expect(toggle).toHaveAttribute("aria-pressed", now);
      }
    }
  });
}

test("a new premium video is announced to followers, and opens by plan", async ({ browser }) => {
  test.slow();
  const [staff, basic, standard, premium] = await Promise.all([1, 2, 3, 4].map(() => open(browser)));
  await Promise.all([
    signInStaff(staff), member("basic")(basic), member("member")(standard), member("premium")(premium),
  ]);
  const follow = async (page: Page, wanted: "true" | "false") => {
    await page.goto("/dashboard");
    const chip = page.locator("button[aria-pressed]").filter({ hasText: /Breathing/ });
    if ((await chip.getAttribute("aria-pressed")) === wanted) return;
    const done = page.waitForResponse((r) => r.request().method() === "POST");
    await chip.click();
    await done;
    await expect(chip).toHaveAttribute("aria-pressed", wanted);
  };
  await Promise.all([follow(standard, "true"), follow(premium, "true")]);

  const title = `Plan clip ${RUN}`;
  await staff.goto("/admin/videos/upload");
  await staff.getByLabel("Choose a video file").setInputFiles(path.join(__dirname, "fixtures/clip.webm"));
  await staff.getByLabel("Title").fill(title);
  await staff.getByLabel("Category").selectOption({ label: "Breathing" });
  await staff.getByLabel("Access level").selectOption("PREMIUM");
  await staff.getByRole("button", { name: "Create video" }).click();

  const heard = (page: Page) => page.getByRole("main").getByRole("button", { name: new RegExp(title) });
  for (const page of [standard, premium]) {
    await expect(async () => {
      await page.goto("/notifications");
      await expect(heard(page)).toBeVisible({ timeout: 1_000 });
    }).toPass({ timeout: 30_000 });
    await heard(page).click();
  }
  // The Member is told which plan opens it; the Premium member just watches.
  await expect(standard.getByRole("dialog")).toContainText(`${title} is a Premium video. Upgrade to Premium`);
  await expect(premium).toHaveURL(/\/library\/plan-clip-/);
  await premium.getByRole("button", { name: "Play", exact: true }).click();
  await expect(premium.getByTestId("current-time")).toHaveText("0:02", { timeout: 15_000 });
  await basic.goto("/notifications");
  await expect(heard(basic)).toHaveCount(0);

  await staff.goto("/admin/videos");
  await staff.getByRole("link", { name: title }).click();
  await staff.getByRole("button", { name: "Delete video" }).click();
  await staff.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
  await expect(staff).toHaveURL(/\/admin\/videos$/);
  await Promise.all([follow(standard, "false"), follow(premium, "false")]);
});
