import type { Metadata } from "next";

import { RetryButton } from "@/components/admin/retry-button";
import { Card } from "@/components/ui/card";
import { requireStaffPage } from "@/lib/auth";
import { prisma } from "@/lib/db";

export const metadata: Metadata = { title: "Activity" };

const EVENT_LABEL: Record<string, string> = {
  VIDEO_PUBLISHED: "New video notice",
  VIDEO_UPDATED: "Video change notice",
  VIDEO_UPLOADED: "Video processing",
  ANNOUNCEMENT: "Announcement",
  EMAIL_REQUESTED: "Email",
};

const when = (date: Date) =>
  date.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

export default async function ActivityPage() {
  await requireStaffPage();
  const [log, failed, waiting] = await Promise.all([
    prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 100 }),
    prisma.outboxEvent.findMany({
      where: { status: "DEAD" },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    prisma.outboxEvent.count({ where: { status: "PENDING" } }),
  ]);

  return (
    <div className="grid gap-6">
      <Card>
        <h2 className="m-0 mb-1 text-[1.4em]">Deliveries</h2>
        <p className="m-0 mb-4 text-muted">
          {waiting === 0 ? "Nothing is waiting to be sent." : `${waiting} waiting to be sent.`}{" "}
          {failed.length === 0 ? "Nothing has failed." : "These gave up after several tries:"}
        </p>
        <ul role="list" className="m-0 flex list-none flex-col gap-3 p-0">
          {failed.map((event) => (
            <li
              key={event.id}
              className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-3"
            >
              <span className="min-w-0 flex-1">
                <strong>{EVENT_LABEL[event.type] ?? event.type}</strong> · {when(event.createdAt)}
                <span className="block break-words text-[0.95em] text-muted">
                  {event.lastError?.slice(0, 200)}
                </span>
              </span>
              <RetryButton eventId={event.id} />
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <h2 className="m-0 mb-1 text-[1.4em]">Staff activity</h2>
        <p className="m-0 mb-4 text-muted">The last 100 changes, newest first. Times are UTC.</p>
        {log.length === 0 ? (
          <p className="m-0 text-muted">Nothing recorded yet.</p>
        ) : (
          <div role="region" aria-label="Staff activity" tabIndex={0} className="relative overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b-2 border-line text-muted">
                  <th scope="col" className="py-2 pr-4">When</th>
                  <th scope="col" className="py-2 pr-4">Who</th>
                  <th scope="col" className="py-2 pr-4">What</th>
                  <th scope="col" className="py-2">Details</th>
                </tr>
              </thead>
              <tbody>
                {log.map((row) => (
                  <tr key={row.id} className="border-b border-line align-top">
                    <td className="whitespace-nowrap py-3 pr-4">{when(row.createdAt)}</td>
                    <td className="py-3 pr-4">{row.actorEmail}</td>
                    <td className="py-3 pr-4 font-semibold">{row.action}</td>
                    <td className="py-3">
                      {row.target}
                      {row.detail ? <span className="text-muted"> · {row.detail}</span> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
