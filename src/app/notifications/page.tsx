import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { NotificationList } from "@/components/notification-list";
import { ReadAloudHeading } from "@/components/preferences-provider";
import { buttonClass } from "@/components/ui/button";
import { getViewer } from "@/lib/auth";
import { getNotifications } from "@/lib/queries";

export const metadata: Metadata = { title: "Notifications" };

const PER_PAGE = 20;

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const [viewer, { page: raw }] = await Promise.all([getViewer(), searchParams]);
  if (!viewer) redirect("/login?next=/notifications");

  const page = Math.min(1000, Math.max(1, Math.trunc(Number(raw)) || 1));
  const { items, unread, total } = await getNotifications(viewer, {
    take: PER_PAGE,
    skip: (page - 1) * PER_PAGE,
  });

  return (
    <main className="mx-auto max-w-[760px] px-7 pb-20 pt-11">
      <ReadAloudHeading text="Notifications" />
      <h1 className="m-0 mb-1.5 text-[2.4em]">Notifications</h1>
      <p className="mb-6 text-[1.15em] text-muted">
        New videos, changes and announcements.{" "}
        <Link href="/account#notifications" className="font-bold text-accent-dark underline">
          Choose what we send you
        </Link>
      </p>

      {total === 0 ? (
        <p className="rounded-card border-2 border-line bg-surface p-8 text-muted">
          Nothing yet. Follow a skill, master or level on your{" "}
          <Link href="/dashboard" className="font-bold text-accent-dark underline">
            dashboard
          </Link>{" "}
          and we’ll tell you when matching videos arrive.
        </p>
      ) : (
        <NotificationList items={items} unread={unread} />
      )}

      <nav aria-label="Pages" className="mt-6 flex justify-between gap-4">
        {page > 1 ? (
          <Link className={buttonClass("outline")} href={`/notifications?page=${page - 1}`}>
            ‹ Newer
          </Link>
        ) : (
          <span />
        )}
        {page * PER_PAGE < total ? (
          <Link className={buttonClass("outline")} href={`/notifications?page=${page + 1}`}>
            Older ›
          </Link>
        ) : null}
      </nav>
    </main>
  );
}
