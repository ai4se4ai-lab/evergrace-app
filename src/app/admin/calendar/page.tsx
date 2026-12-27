import type { Metadata } from "next";

import { Calendar } from "@/components/admin/calendar/calendar";
import { requireStaffPage } from "@/lib/auth";
import { isDay } from "@/lib/calendar";
import { prisma } from "@/lib/db";
import { localDay } from "@/lib/practice";
import { getSchedule } from "@/lib/schedule";
import { stripEmpty } from "@/lib/search-params";

export const metadata: Metadata = { title: "Calendar" };

export default async function AdminCalendarPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireStaffPage();
  const [params, events, masters] = await Promise.all([
    searchParams.then(stripEmpty),
    getSchedule(),
    prisma.master.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);

  return (
    <Calendar
      events={events}
      masters={masters}
      today={localDay(new Date(), viewer.timezone)}
      initialDay={isDay(params.date) ? params.date : null}
      initialView={params.view}
      asked={{ event: params.event, create: params.new === "1" }}
    />
  );
}
