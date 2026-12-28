import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";

import { audit } from "@/lib/audit";
import { getViewer } from "@/lib/auth";
import { deviceName } from "@/lib/device";
import { githubConfigured } from "@/lib/env";
import { attachmentName, AUDIT_ACTION, fileProblem, issueBody, MAX_FILE_BYTES, MAX_FILES, type Attachment } from "@/lib/feedback";
import { createIssue, GitHubError, storeAttachments } from "@/lib/github";
import { withinLimit } from "@/lib/rate-limit";
import { feedbackSchema } from "@/lib/validation";

const refuse = (error: string, status: number) => NextResponse.json({ error }, { status });

/** Sends a report, with its files, to GitHub. A route because actions take only small bodies. */
export async function POST(request: NextRequest) {
  const staff = await getViewer();
  if (staff?.role !== "ADMIN") return refuse("Staff only.", 403);
  if (!githubConfigured()) return refuse("Feedback isn’t connected to GitHub yet.", 503);

  // A little over the files themselves, for the text around them.
  if (Number(request.headers.get("content-length")) > MAX_FILES * MAX_FILE_BYTES + 1024 ** 2) {
    return refuse("Those files are too big together. Files can be up to 10 MB each.", 413);
  }
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return refuse("The report didn’t arrive whole. Please send it again.", 400);
  }

  const parsed = feedbackSchema.safeParse({
    kind: form.get("kind"),
    title: form.get("title"),
    details: form.get("details"),
    where: form.get("where") ?? undefined,
  });
  if (!parsed.success) return refuse(parsed.error.issues[0].message, 400);
  const files = form.getAll("files").filter((entry): entry is File => typeof entry !== "string");
  if (files.length > MAX_FILES) return refuse(`Attach up to ${MAX_FILES} files.`, 400);
  const problem = files.map(fileProblem).find(Boolean);
  if (problem) return refuse(problem, 400);

  if (!(await withinLimit(`feedback:${staff.id}`, 20, 3600))) {
    return refuse("That’s a lot of reports. Please wait an hour before sending more.", 429);
  }

  const { kind, title, details, where } = parsed.data;
  let issue: { number: number; url: string };
  try {
    // Files first, so an issue never points at something that isn't there.
    const attachments: Attachment[] = files.length === 0 ? [] : await storeAttachments(
      `${new Date().toISOString().slice(0, 10)}-${randomUUID()}`,
      await Promise.all(files.map(async (file, index) => ({
        name: attachmentName(file.name, index),
        bytes: new Uint8Array(await file.arrayBuffer()),
      }))),
    );
    issue = await createIssue(kind, title, issueBody({
      details, where, attachments, device: deviceName(request.headers.get("user-agent")),
    }));
  } catch (error) {
    console.error("[feedback] could not send:", error);
    if (error instanceof GitHubError && [401, 403, 404].includes(error.status)) {
      return refuse("GitHub refused the report. The access key may have expired or lack permission. Please tell your developer.", 502);
    }
    if (error instanceof GitHubError) return refuse("GitHub couldn’t take the report. Please try again in a few minutes.", 502);
    return refuse("GitHub didn’t answer. Wait a minute, then reload the page to see if your report is listed before sending it again.", 504);
  }
  // No staff name goes to GitHub, which may be public; who sent it is kept here.
  await audit(staff, AUDIT_ACTION[kind], title, `#${issue.number}`);
  return NextResponse.json(issue);
}
