import type { Metadata } from "next";

import { FeedbackForm } from "@/components/admin/feedback-form";
import { Card } from "@/components/ui/card";
import { requireStaffPage } from "@/lib/auth";
import { relativeTime } from "@/lib/domain";
import { githubConfigured, githubGaps } from "@/lib/env";
import { KIND_LABEL } from "@/lib/feedback";
import { reportsArePublic, sentReports, type SentReport } from "@/lib/github";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Feedback" };

const STATE: Record<SentReport["state"], [label: string, tone: string]> = {
  open: ["Waiting", "bg-warn-soft text-warn"],
  done: ["Done", "bg-success-soft text-success"],
  declined: ["Closed", "bg-line text-fg"],
};

export default async function FeedbackPage() {
  await requireStaffPage();

  if (!githubConfigured()) {
    return (
      <Card>
        <h2 className="m-0 mb-1 text-[1.4em]">Feedback isn’t connected yet</h2>
        <p className="m-0">
          Reports go to the developers through GitHub. Ask your developer to add{" "}
          {githubGaps().map((name, index) => (
            <span key={name}>{index > 0 ? " and " : ""}<code className="break-all">{name}</code></span>
          ))}{" "}
          on the server.
        </p>
      </Card>
    );
  }

  const [reports, isPublic] = await Promise.all([sentReports(), reportsArePublic()]);
  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <Card>
        <h2 className="m-0 mb-1 text-[1.4em]">Tell the developers</h2>
        <p className="m-0 mb-5 text-muted">Describe it in your own words. No technical knowledge is needed.</p>
        <FeedbackForm isPublic={isPublic} />
      </Card>

      <Card>
        <h2 className="m-0 mb-4 text-[1.4em]">Already sent</h2>
        {reports === null ? (
          <p className="m-0 text-muted">The list can’t be loaded from GitHub right now.</p>
        ) : reports.length === 0 ? (
          <p className="m-0 text-muted">Nothing sent yet.</p>
        ) : null}
        <ul role="list" className="m-0 flex list-none flex-col gap-4 p-0">
          {reports?.map((report) => {
            const [label, tone] = STATE[report.state];
            return (
              <li key={report.number} className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
                <div className="min-w-0 flex-1">
                  <a
                    href={report.url}
                    target="_blank"
                    rel="noreferrer"
                    className="break-words font-bold text-accent-dark underline underline-offset-[3px]"
                  >
                    {report.title}
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                  <p className="m-0 mt-1 text-[0.95em] text-muted">
                    {KIND_LABEL[report.kind]} · {relativeTime(report.createdAt)}
                  </p>
                </div>
                <span className={cn("rounded-full px-3 py-1 text-[0.88em] font-bold", tone)}>{label}</span>
              </li>
            );
          })}
        </ul>
      </Card>
    </div>
  );
}
