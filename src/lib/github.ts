import "server-only";

import { prisma } from "./db";
import { env } from "./env";
import { AUDIT_ACTION, FEEDBACK_LABEL, GITHUB_LABEL, type Attachment, type FeedbackKind } from "./feedback";

/**
 * Turns staff feedback into GitHub issues. GitHub has no API for attaching a
 * file to an issue, so files are committed to a branch of their own, which
 * shares nothing with the code, and the issue links to them.
 */
const FILES_BRANCH = "feedback-attachments";

export class GitHubError extends Error {
  constructor(readonly status: number, path: string) {
    super(`GitHub answered ${status} for ${path}.`);
  }
}

async function api<T>(path: string, init: { method?: string; body?: unknown; wait?: number } = {}): Promise<T> {
  const { token, repo, apiBase } = env.github;
  const response = await fetch(`${apiBase}/repos/${repo}${path}`, {
    method: init.method ?? "GET",
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(init.wait ?? 60_000),
  });
  if (!response.ok) throw new GitHubError(response.status, path.split("?")[0]);
  return (await response.json()) as T;
}

type Sha = { sha: string };
const post = <T>(path: string, body: unknown) => api<T>(path, { method: "POST", body });

/** Saves the files in one commit and returns where each can be seen. */
export async function storeAttachments(
  folder: string,
  files: { name: string; bytes: Uint8Array }[],
): Promise<Attachment[]> {
  const tree: { path: string; mode: "100644"; type: "blob"; sha: string }[] = [];
  for (const { name, bytes } of files) {
    const { sha } = await post<Sha>("/git/blobs", { content: Buffer.from(bytes).toString("base64"), encoding: "base64" });
    tree.push({ path: `${folder}/${name}`, mode: "100644", type: "blob", sha });
  }

  // Someone else may add files at the same moment; then ours go on top of theirs.
  for (let attempt = 1; ; attempt += 1) {
    const tip = await branchTip();
    const base = tip ? (await api<{ tree: Sha }>(`/git/commits/${tip}`)).tree.sha : undefined;
    const { sha: treeSha } = await post<Sha>("/git/trees", { tree, ...(base ? { base_tree: base } : {}) });
    const { sha } = await post<Sha>("/git/commits", {
      message: "Add feedback attachments [skip ci]",
      tree: treeSha,
      parents: tip ? [tip] : [],
    });
    try {
      if (tip) await api(`/git/refs/heads/${FILES_BRANCH}`, { method: "PATCH", body: { sha } });
      else await post("/git/refs", { ref: `refs/heads/${FILES_BRANCH}`, sha });
      return files.map(({ name }) => ({
        name,
        url: `https://github.com/${env.github.repo}/blob/${sha}/${folder}/${name}?raw=true`,
      }));
    } catch (error) {
      if (attempt >= 3 || !(error instanceof GitHubError) || ![409, 422].includes(error.status)) throw error;
    }
  }
}

async function branchTip(): Promise<string | null> {
  try {
    return (await api<{ object: Sha }>(`/git/ref/heads/${FILES_BRANCH}`)).object.sha;
  } catch (error) {
    if (error instanceof GitHubError && error.status === 404) return null;
    throw error;
  }
}

export async function createIssue(kind: FeedbackKind, title: string, body: string): Promise<{ number: number; url: string }> {
  const issue = await post<{ number: number; html_url: string }>("/issues", {
    title,
    body,
    labels: [GITHUB_LABEL[kind], FEEDBACK_LABEL],
  });
  return { number: issue.number, url: issue.html_url };
}

export type SentReport = {
  number: number;
  title: string;
  url: string;
  kind: FeedbackKind;
  state: "open" | "done" | "declined";
  createdAt: Date;
};

type Issue = {
  number: number;
  title: string;
  html_url: string;
  state: string;
  state_reason?: string | null;
  created_at: string;
  labels: { name: string }[];
};

/**
 * What was sent in the last few minutes, from our own record. GitHub's list
 * takes a while to include a new issue, and a report that seems to be missing
 * would be sent twice.
 */
async function justSent(): Promise<SentReport[]> {
  const rows = await prisma.auditLog.findMany({
    where: { action: { in: Object.values(AUDIT_ACTION) }, createdAt: { gt: new Date(Date.now() - 10 * 60_000) } },
    orderBy: { createdAt: "desc" },
    take: 20,
  });
  return rows.map((row) => {
    const number = Number(row.detail.slice(1));
    return {
      number,
      title: row.target,
      url: `https://github.com/${env.github.repo}/issues/${number}`,
      kind: row.action === AUDIT_ACTION.feature ? "feature" : "bug",
      state: "open",
      createdAt: row.createdAt,
    };
  });
}

/** Reports already sent, newest first, or null when GitHub can't be asked. */
export async function sentReports(): Promise<SentReport[] | null> {
  try {
    const issues = await api<Issue[]>(`/issues?labels=${FEEDBACK_LABEL}&state=all&per_page=20`, { wait: 6_000 });
    const listed = issues.map((issue): SentReport => ({
      number: issue.number,
      title: issue.title,
      url: issue.html_url,
      kind: issue.labels.some(({ name }) => name === GITHUB_LABEL.feature) ? "feature" : "bug",
      state: issue.state === "open" ? "open" : issue.state_reason === "completed" || !issue.state_reason ? "done" : "declined",
      createdAt: new Date(issue.created_at),
    }));
    const missing = (await justSent()).filter(({ number }) => !listed.some((report) => report.number === number));
    return [...missing, ...listed];
  } catch (error) {
    console.error("[feedback] could not list reports:", error);
    return null;
  }
}

/** Whether strangers can read the reports. Assumed so unless GitHub says otherwise. */
export async function reportsArePublic(): Promise<boolean> {
  try {
    return !(await api<{ private: boolean }>("", { wait: 6_000 })).private;
  } catch {
    return true;
  }
}
