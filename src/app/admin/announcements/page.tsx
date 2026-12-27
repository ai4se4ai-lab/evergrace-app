import type { Metadata } from "next";

import { AnnouncementForm } from "@/components/admin/announcement-form";
import { Card } from "@/components/ui/card";
import { requireStaffPage } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { shortWhen } from "@/lib/calendar";
import { relativeTime } from "@/lib/domain";
import { localDay } from "@/lib/practice";
import { getWritableClasses } from "@/lib/schedule";

export const metadata: Metadata = { title: "Announcements" };

export default async function AnnouncementsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireStaffPage();
  const { class: asked } = await searchParams;
  const [classes, categories, sent] = await Promise.all([
    getWritableClasses(localDay(new Date(), viewer.timezone), typeof asked === "string" ? asked : undefined),
    prisma.category.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.announcement.findMany({ orderBy: { createdAt: "desc" }, take: 20 }),
  ]);

  // A class that has gone leaves the choice empty: falling back to everyone could
  // send a message meant for a few people to all of them.
  const initial = !asked ? "ALL" : classes.some((event) => event.id === asked) ? `CLASS:${asked}` : "";

  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <Card>
        <h2 className="m-0 mb-1 text-[1.4em]">Send an announcement</h2>
        <p className="m-0 mb-5 text-muted">
          It appears in members’ EverGrace notifications. Only those who turned on email in their
          account get an email too. It can’t be taken back.
        </p>
        <AnnouncementForm
          key={String(asked)}
          categories={categories}
          classes={classes.map((event) => ({ id: event.id, name: `${event.title} (${shortWhen(event)})`, people: event.people }))}
          initial={initial}
        />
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
                {row.inAppCount !== null ? ` · ${row.inAppCount} in notifications` : ""}
                {row.emailCount !== null ? ` · ${row.emailCount} by email` : ""}
              </p>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
