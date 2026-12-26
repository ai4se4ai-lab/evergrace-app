import { expect, type Page } from "@playwright/test";

/** Shared steps. The suites run against a whole stack: app, database, mailbox. */

export const MAIL_URL = process.env.E2E_MAIL_URL ?? "http://localhost:8025";
export const ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL ?? "admin@evergrace.example";
export const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD ?? "EverGrace!Admin1";

/** Unique per run, so leftovers from a failed run never clash. */
export const RUN = `E2E${Date.now().toString(36).slice(-6)}`;
let people = 0;
export const newEmail = () => `${RUN.toLowerCase()}-${(people += 1)}-${process.pid}@example.com`;

type Message = { Subject: string; Text: string };

/** The newest email to an address, waiting for it to arrive. */
export async function emailTo(address: string, subject: RegExp): Promise<Message> {
  let found: Message | undefined;
  await expect
    .poll(
      async () => {
        const query = encodeURIComponent(`to:"${address}"`);
        const { messages } = await (await fetch(`${MAIL_URL}/api/v1/search?query=${query}`)).json();
        const match = messages.find((message: Message) => subject.test(message.Subject));
        if (match) found = await (await fetch(`${MAIL_URL}/api/v1/message/${match.ID}`)).json();
        return Boolean(found);
      },
      { message: `an email to ${address}`, timeout: 20_000 },
    )
    .toBe(true);
  return found!;
}

export const linkIn = (message: Message): string => message.Text.match(/https?:\/\/\S+/)![0];

export async function signInMember(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Your email address").fill(email);
  await page.getByRole("button", { name: /magic link|sign-in link|send/i }).click();
  await expect(page.getByRole("status")).toContainText("sent a sign-in link");
  await page.goto(linkIn(await emailTo(email, /sign-in link/)));
}

export async function signInStaff(page: Page, email = ADMIN_EMAIL, password = ADMIN_PASSWORD) {
  await page.goto("/admin/login");
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in to admin" }).click();
  await expect(page).toHaveURL(/\/admin\/reports/);
}

type Answers = { mobility?: string; surgery?: string; dizzy?: string; joints?: string };

export async function checkIn(page: Page, answers: Answers = {}) {
  const chosen = {
    mobility: "Seated in a chair", surgery: "No", dizzy: "Rarely or never", joints: "No", ...answers,
  };
  await page.goto("/onboarding");
  await page.getByRole("button", { name: "Start the check-in" }).click();
  for (const answer of [chosen.mobility, chosen.surgery, chosen.dizzy, chosen.joints]) {
    await page.getByText(answer, { exact: true }).click();
    await page.getByRole("button", { name: /Continue|See my/ }).click();
  }
}

/** Goes through the whole sign-up, as a new member would. */
export async function signUp(page: Page, answers?: Answers): Promise<string> {
  const email = newEmail();
  await checkIn(page, answers);
  await page.getByLabel("Your name (optional)").fill("Eva Tester");
  await page.getByLabel("Your age (optional)").fill("70");
  await page.getByLabel("Your email address").fill(email);
  await page.locator("form").getByRole("button").click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await page.goto(linkIn(await emailTo(email, /sign-in link/)));
  await expect(page).toHaveURL(/\/dashboard/);
  return email;
}

export async function choosePlan(page: Page, plan: "Basic" | "Member" | "Premium") {
  await page.goto("/account");
  await page.getByRole("button", { name: /Manage \/ upgrade plan/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: new RegExp(`(Upgrade|Switch) to ${plan}`) }).click();
  await page.getByRole("button", { name: /Confirm (upgrade|change)/ }).click();
  await expect(page).toHaveURL(/\/account\?(upgraded|changed)=1/);
}

/** Our own alerts: Next.js keeps a hidden one of its own on every page. */
export const alerts = (page: Page) => page.locator('[role="alert"]:not(#__next-route-announcer__)');
