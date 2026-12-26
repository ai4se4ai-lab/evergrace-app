import type { Metadata } from "next";

import { ExportLinks } from "@/components/admin/export-links";
import { RosterFilters } from "@/components/admin/roster-filters";
import { RosterTable } from "@/components/admin/roster-table";
import { Card, SectionHeading } from "@/components/ui/card";
import { requireStaffPage } from "@/lib/auth";
import { getRoster } from "@/lib/queries";
import { filterQuery } from "@/lib/roster";
import { stripEmpty } from "@/lib/search-params";
import { rosterFilterSchema } from "@/lib/validation";

export const metadata: Metadata = { title: "Members" };

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireStaffPage();
  const raw = await searchParams;
  // A mistyped address shows everyone rather than an error.
  const filter = rosterFilterSchema.safeParse(stripEmpty(raw)).data ?? {};
  const roster = await getRoster(filter);
  const query = filterQuery(filter);

  return (
    <Card>
      <SectionHeading title="All members">
        <ExportLinks report="members" query={query} />
      </SectionHeading>

      <RosterFilters action="/admin/users" filter={filter} />

      <p className="m-0 mb-3 text-muted">
        Showing {roster.length} {roster.length === 1 ? "member" : "members"}
      </p>

      <RosterTable rows={roster} columns="full" />
    </Card>
  );
}
