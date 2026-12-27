import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ClassPeople } from "@/components/admin/calendar/class-people";
import { buttonClass } from "@/components/ui/button";
import { requireStaffPage } from "@/lib/auth";
import { repeats, say, timesOf } from "@/lib/calendar";
import { prisma } from "@/lib/db";
import { getSchedule } from "@/lib/schedule";

export const metadata: Metadata = { title: "People in a class" };

export default async function ClassPage({ params }: { params: Promise<{ eventId: string }> }) {
  await requireStaffPage();
  const { eventId } = await params;
  const [[event], rows] = await Promise.all([
    getSchedule(eventId),
    prisma.classMember.findMany({
      where: { eventId },
      select: {
        user: {
          select: { id: true, name: true, email: true, avatar: true, suspendedAt: true, notifyInApp: true, notifyEmail: true },
        },
      },
    }),
  ]);
  if (!event) notFound();

  const people = rows
    .map(({ user: { suspendedAt, name, ...user } }) => ({ ...user, name: name ?? user.email, suspended: suspendedAt !== null }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const day = say(event.startsOn, { weekday: "long", month: "long", day: "numeric", year: "numeric" });

  return (
    <div>
      <Link
        href={`/admin/calendar?event=${event.id}`}
        className="mb-4 inline-flex min-h-touch items-center gap-2 py-2 font-semibold text-accent-dark"
      >
        ‹ Back to the calendar
      </Link>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="m-0 break-words text-[1.8em]">{event.title}</h2>
          <p className="m-0 mt-1.5 text-muted">
            {[repeats(event) ?? day, timesOf(event), event.location, event.masterName].filter(Boolean).join(" · ")}
          </p>
        </div>
        {people.length > 0 ? (
          <Link href={`/admin/announcements?class=${event.id}`} className={buttonClass("primary", "md")}>
            Write to this class
          </Link>
        ) : null}
      </div>
      <ClassPeople eventId={event.id} people={people} />
    </div>
  );
}
