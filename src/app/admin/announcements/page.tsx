import type { Metadata } from "next";

import { AnnouncementForm } from "@/components/admin/announcement-form";
import { Card } from "@/components/ui/card";
import { requireStaffPage } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { relativeTime } from "@/lib/domain";

export const metadata: Metadata = { title: "Announcements" };

export default async function AnnouncementsPage() {
  await requireStaffPage();
  const [categories, sent] = await Promise.all([
    prisma.category.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.announcement.findMany({ orderBy: { createdAt: "desc" }, take: 20 }),
  ]);

  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <Card>
        <h2 className="m-0 mb-1 text-[1.4em]">Send an announcement</h2>
        <p className="m-0 mb-5 text-muted">
          It appears in members’ notifications, and by email for those who chose that. It can’t be
          taken back.
        </p>
        <AnnouncementForm categories={categories} />
      </Card>
      <Card>
        <h2 className="m-0 mb-4 text-[1.4em]">Sent</h2>
        {sent.length === 0 ? <p className="m-0 text-muted">Nothing sent yet.</p> : null}
        <ul role="list" className="m-0 flex list-none flex-col gap-4 p-0">
          {sent.map((row) => (
            <li key={row.id} className="border-b border-line pb-4">
              <strong className="text-[1.1em]">{row.title}</strong>
              <p className="m-0 mt-1 whitespace-pre-line">{row.body}</p>
              <p className="m-0 mt-1 text-[0.95em] text-muted">
                {row.audienceLabel} · {relativeTime(row.createdAt)}
              </p>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
