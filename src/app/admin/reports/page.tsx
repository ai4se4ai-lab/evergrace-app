import type { Metadata } from "next";

import { ExportLinks } from "@/components/admin/export-links";
import { RosterFilters } from "@/components/admin/roster-filters";
import { RosterTable } from "@/components/admin/roster-table";
import { SignupsBarChart } from "@/components/charts/signups-bar-chart";
import { Card, SectionHeading } from "@/components/ui/card";
import { requireStaffPage } from "@/lib/auth";
import { getReportSummary, getRoster } from "@/lib/queries";
import { filterQuery } from "@/lib/roster";
import { stripEmpty } from "@/lib/search-params";
import { rosterFilterSchema } from "@/lib/validation";

export const metadata: Metadata = { title: "Reports & impact" };

export default async function AdminReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireStaffPage();
  const raw = await searchParams;
  // A mistyped address shows everyone rather than an error.
  const filter = rosterFilterSchema.safeParse(stripEmpty(raw)).data ?? {};

  const [summary, roster] = await Promise.all([getReportSummary(), getRoster(filter)]);
  const query = filterQuery(filter);

  return (
    <div>
      <div className="mb-7 grid gap-[18px] sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Total members" value={summary.totalMembers.toLocaleString("en-US")} />
        <Kpi label="Active this week" value={summary.activeThisWeek.toLocaleString("en-US")} />
        <Kpi label="Avg. progress" value={`${summary.averageProgress}%`} />
        <Kpi label="Retention (30d)" value={`${summary.retention30}%`} />
      </div>

      <Card className="mb-7">
        <h2 className="m-0 mb-1 text-[1.4em]">New members per month</h2>
        <p className="m-0 mb-5 text-muted">Sign-up growth over the last 8 months.</p>
        <SignupsBarChart data={summary.signupsByMonth} />
      </Card>

      <Card>
        <SectionHeading title="Member progress report">
          <ExportLinks report="progress" query={query} />
        </SectionHeading>

        <RosterFilters action="/admin/reports" filter={filter} />

        <p className="m-0 mb-3 text-muted">
          Showing {roster.length} {roster.length === 1 ? "member" : "members"}
        </p>

        <RosterTable rows={roster} columns="progress" />
      </Card>
    </div>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-card border-2 border-line bg-surface p-[22px]">
      <div className="mb-1.5 font-semibold text-muted">{label}</div>
      <div className="text-[2.4em] font-bold leading-none text-accent">{value}</div>
    </div>
  );
}
