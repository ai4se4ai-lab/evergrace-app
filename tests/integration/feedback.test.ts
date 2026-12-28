import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { POST } from "@/app/api/admin/feedback/route";
import { prisma } from "@/lib/db";
import { sentReports } from "@/lib/github";
import * as fx from "../setup/fixtures";

type Call = { method: string; path: string; body: Record<string, unknown> };
let calls: Call[];
/** Answers that replace the usual ones, by "METHOD /path". */
let answers: Record<string, () => Response>;

beforeEach(async () => {
  await fx.reset();
  calls = [];
  answers = {};
  vi.stubEnv("GITHUB_PERSONAL_ACCESS_TOKEN", "a-secret-token");
  vi.stubEnv("FEEDBACK_GITHUB_REPO", "owner/name");
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    const path = String(url).replace("https://api.github.com/repos/owner/name", "");
    const method = init?.method ?? "GET";
    calls.push({ method, path, body: init?.body ? JSON.parse(String(init.body)) : {} });
    const own = answers[`${method} ${path}`];
    if (own) return own();
    if (path === "/git/ref/heads/feedback-attachments") return new Response("{}", { status: 404 });
    if (path === "/issues") return Response.json({ number: 7, html_url: "https://github.com/owner/name/issues/7" });
    return Response.json({ sha: `sha-${path.split("/").pop()}`, tree: { sha: "old-tree" } });
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function send(values: Record<string, string> = {}, files: File[] = []) {
  const body = fx.form({ kind: "bug", title: "It broke", details: "I clicked and it broke.", ...values });
  for (const file of files) body.append("files", file);
  return POST(fx.http("/api/admin/feedback", { method: "POST", body }));
}
const errorOf = async (response: Response) => (await response.json()).error as string;
const sentTo = (path: string, method = "POST") => calls.filter((call) => call.path === path && call.method === method);
const picture = (name = "shot.png") => new File(["picture"], name, { type: "image/png" });

it("is for staff only", async () => {
  expect((await send()).status).toBe(403);
  await fx.signInAs(await fx.member());
  expect((await send()).status).toBe(403);
  expect(calls).toEqual([]);
});

it("creates an issue without saying who sent it, and records that here", async () => {
  const boss = await fx.staff();
  await fx.signInAs(boss);
  const response = await send({ kind: "feature", title: "Print the list" });
  expect(await response.json()).toEqual({ number: 7, url: "https://github.com/owner/name/issues/7" });
  expect(calls).toHaveLength(1);
  expect(calls[0].body).toMatchObject({ title: "Print the list", labels: ["enhancement", "feedback"] });
  expect(JSON.stringify(calls)).not.toContain(boss.email);
  expect(await prisma.auditLog.findFirst()).toMatchObject({ actorEmail: boss.email, action: "Suggested a feature", detail: "#7" });
});

it("starts the files branch apart from the code, and shows the files in the issue", async () => {
  await fx.signInAs(await fx.staff());
  expect((await send({}, [picture(), new File(["x"], "list.pdf")])).status).toBe(200);
  expect(sentTo("/git/blobs")[0].body.content).toBe(Buffer.from("picture").toString("base64"));
  expect(sentTo("/git/commits")[0].body.parents).toEqual([]);
  expect(sentTo("/git/refs")[0].body.ref).toBe("refs/heads/feedback-attachments");
  const body = String(sentTo("/issues")[0].body.body);
  expect(body).toMatch(/!\[1-shot\.png\]\(https:\/\/github\.com\/owner\/name\/blob\/sha-commits\/[\w-]+\/1-shot\.png\?raw=true\)/);
  expect(body).toContain("\n[2-list.pdf](");
});

it("adds to the branch when it is there, trying again if someone else was first", async () => {
  await fx.signInAs(await fx.staff());
  answers["GET /git/ref/heads/feedback-attachments"] = () => Response.json({ object: { sha: "tip" } });
  let tries = 0;
  answers["PATCH /git/refs/heads/feedback-attachments"] = () => new Response("{}", { status: (tries += 1) === 1 ? 422 : 200 });
  expect((await send({}, [picture()])).status).toBe(200);
  expect(tries).toBe(2);
  expect(sentTo("/git/trees")[0].body.base_tree).toBe("old-tree");
  expect(sentTo("/git/commits")[0].body.parents).toEqual(["tip"]);
  expect(sentTo("/issues")).toHaveLength(1);
});

it("sends nothing when something is wrong with the report", async () => {
  await fx.signInAs(await fx.staff());
  expect(await errorOf(await send({ title: " " }))).toContain("few words");
  expect(await errorOf(await send({ kind: "other" }))).toContain("problem or an idea");
  expect(await errorOf(await send({}, [picture("page.html")]))).toContain("can’t be attached");
  expect(await errorOf(await send({}, Array.from({ length: 6 }, () => picture())))).toContain("up to 5");
  expect(calls).toEqual([]);
});

it("explains a refusal in plain words, and creates no issue without its files", async () => {
  await fx.signInAs(await fx.staff());
  answers["POST /git/blobs"] = () => new Response("{}", { status: 403 });
  const response = await send({}, [picture()]);
  expect(response.status).toBe(502);
  expect(await errorOf(response)).toContain("tell your developer");
  expect(sentTo("/issues")).toEqual([]);
  expect(await prisma.auditLog.count()).toBe(0);
});

it("says so when it isn't connected", async () => {
  await fx.signInAs(await fx.staff());
  vi.stubEnv("GITHUB_PERSONAL_ACCESS_TOKEN", "");
  expect((await send()).status).toBe(503);
  expect(calls).toEqual([]);
});

it("lists a new report at once, before GitHub does, and only once after", async () => {
  await fx.signInAs(await fx.staff());
  await send({ kind: "feature", title: "Print the list" });
  const list = "GET /issues?labels=feedback&state=all&per_page=20";
  answers[list] = () => Response.json([]);
  expect(await sentReports()).toMatchObject([{ number: 7, title: "Print the list", kind: "feature", state: "open", url: "https://github.com/owner/name/issues/7" }]);
  answers[list] = () => Response.json([
    { number: 7, title: "Print the list", html_url: "https://x", state: "closed", created_at: new Date().toISOString(), labels: [] },
  ]);
  expect(await sentReports()).toMatchObject([{ number: 7, state: "done" }]);
});

it("lists what was sent and what became of it", async () => {
  const issue = (number: number, more: object) => ({
    number, title: `Report ${number}`, html_url: "https://x", state: "closed", created_at: "2026-01-01T00:00:00Z", labels: [{ name: "bug" }], ...more,
  });
  const list = "GET /issues?labels=feedback&state=all&per_page=20";
  answers[list] = () => Response.json([
    issue(1, { state: "open", labels: [{ name: "enhancement" }] }),
    issue(2, { state_reason: "completed" }),
    issue(3, { state_reason: "not_planned" }),
  ]);
  expect((await sentReports())?.map(({ kind, state }) => [kind, state])).toEqual([["feature", "open"], ["bug", "done"], ["bug", "declined"]]);
  answers[list] = () => new Response("{}", { status: 500 });
  expect(await sentReports()).toBeNull();
});
