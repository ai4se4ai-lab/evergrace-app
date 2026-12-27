import { NextResponse, type NextRequest } from "next/server";

import { audit } from "@/lib/audit";
import { getViewer } from "@/lib/auth";
import { ACCESS_LABEL, lastActiveLabel, MEMBER_STATUS_LABEL, PLAN_LABEL, STATUS_LABEL, TRACK_LABEL } from "@/lib/domain";
import { getAdminCatalog, getRoster, type RosterRow } from "@/lib/queries";
import { toCsv, toPdf, type Report } from "@/lib/reports";
import { filterNote } from "@/lib/roster";
import { stripEmpty } from "@/lib/search-params";
import { rosterFilterSchema, videoFilterSchema } from "@/lib/validation";

type Build = (params: Record<string, string>) => Promise<Report>;

const age = (row: RosterRow) => (row.age === null ? "—" : String(row.age));
const track = (row: RosterRow) => (row.track ? TRACK_LABEL[row.track] : "—");

/** Uses the query behind the screen, so a file always matches what was shown. */
const reports: Record<string, Build> = {
  async progress(params) {
    const filter = rosterFilterSchema.parse(params);
    return {
      title: "Member Progress Report",
      note: filterNote(filter),
      headers: ["Name", "Age", "Class", "Plan", "Sessions", "Progress", "Last active", "Status"],
      rows: (await getRoster(filter)).map((row) => [
        row.name, age(row), track(row), PLAN_LABEL[row.plan], String(row.sessions),
        `${row.progress}%`, lastActiveLabel(row.lastActiveAt), MEMBER_STATUS_LABEL[row.status],
      ]),
    };
  },
  async members(params) {
    const filter = rosterFilterSchema.parse(params);
    return {
      title: "Member Roster",
      note: filterNote(filter),
      headers: ["Name", "Email", "Age", "Class", "Plan", "Joined", "Progress", "Status"],
      rows: (await getRoster(filter)).map((row) => [
        row.name, row.email, age(row), track(row), PLAN_LABEL[row.plan],
        row.joined.toLocaleDateString("en-US", { month: "short", year: "numeric" }),
        `${row.progress}%`, MEMBER_STATUS_LABEL[row.status],
      ]),
    };
  },
  async videos(params) {
    const filter = videoFilterSchema.parse(params);
    return {
      title: "Video Catalog",
      note: filter.status ? ` · Status ${STATUS_LABEL[filter.status]}` : " · All videos",
      headers: ["Title", "Category", "Master", "Level", "Duration", "Access level", "Status"],
      rows: (await getAdminCatalog(filter)).map((row) => [
        row.title, row.categoryName, row.masterName ?? "—", row.levelName ?? "—",
        row.durationLabel, ACCESS_LABEL[row.access], STATUS_LABEL[row.status],
      ]),
    };
  },
};

export async function GET(request: NextRequest, { params }: { params: Promise<{ report: string }> }) {
  const viewer = await getViewer();
  if (viewer?.role !== "ADMIN") return NextResponse.json({ error: "Staff only." }, { status: 403 });

  const { report: name } = await params;
  const { format = "pdf", ...filters } = stripEmpty(Object.fromEntries(request.nextUrl.searchParams));
  if (!Object.hasOwn(reports, name) || !["pdf", "csv"].includes(format)) {
    return NextResponse.json({ error: "Unknown report" }, { status: 404 });
  }
  if (!(name === "videos" ? videoFilterSchema : rosterFilterSchema).safeParse(filters).success) {
    return NextResponse.json({ error: "Invalid filter" }, { status: 400 });
  }
  const report = await reports[name](filters);
  // Member exports contain health-related data leaving the system.
  if (name !== "videos") {
    await audit(viewer, "Exported members", `${report.title} (${format.toUpperCase()})`, `${report.rows.length} rows`);
  }

  const body = format === "csv" ? toCsv(report) : Buffer.from(await toPdf(report));
  return new NextResponse(body, {
    headers: {
      "Content-Type": format === "csv" ? "text/csv; charset=utf-8" : "application/pdf",
      "Content-Disposition": `attachment; filename="evergrace-${name}.${format}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
