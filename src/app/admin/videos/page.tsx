import type { Metadata } from "next";
import Link from "next/link";

import { CatalogTable } from "@/components/admin/catalog-table";
import { ExportLinks } from "@/components/admin/export-links";
import { SubTabs } from "@/components/admin/sub-tabs";
import { VideoSubTabs } from "@/components/admin/video-sub-tabs";
import { PlusIcon } from "@/components/icons";
import { buttonClass } from "@/components/ui/button";
import { Card, SectionHeading } from "@/components/ui/card";
import { requireStaffPage } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { STATUS_LABEL, VIDEO_STATUSES } from "@/lib/domain";
import { getAdminCatalog } from "@/lib/queries";
import { stripEmpty } from "@/lib/search-params";
import { videoFilterSchema } from "@/lib/validation";

export const metadata: Metadata = { title: "Videos" };

export default async function AdminVideosPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireStaffPage();
  const { status } = videoFilterSchema.safeParse(stripEmpty(await searchParams)).data ?? {};
  const [rows, levelCount, counts] = await Promise.all([
    getAdminCatalog({ status }),
    prisma.level.count(),
    prisma.video.groupBy({ by: ["status"], _count: true }),
  ]);
  const views = VIDEO_STATUSES.map((key) => ({
    key,
    count: counts.find((row) => row.status === key)?._count ?? 0,
  })).filter(({ key, count }) => count > 0 || key === status);

  return (
    <div>
      <VideoSubTabs levelCount={levelCount} />

      <Card>
        <SectionHeading title={`${status ? `${STATUS_LABEL[status]} videos` : "Video catalog"} (${rows.length})`}>
          <div className="flex flex-wrap gap-3">
            <ExportLinks report="videos" query={status ? `status=${status}` : ""} />
            <Link href="/admin/videos/upload" className={buttonClass("primary", "sm")}>
              <PlusIcon /> Upload video
            </Link>
          </div>
        </SectionHeading>

        {views.length > 1 || status ? (
          <SubTabs
            label="Videos by status"
            tabs={[
              { href: "/admin/videos", label: "All", active: !status },
              ...views.map(({ key, count }) => ({
                href: `/admin/videos?status=${key}`,
                label: `${STATUS_LABEL[key]} (${count})`,
                active: status === key,
              })),
            ]}
          />
        ) : null}

        <CatalogTable rows={rows} filtered={Boolean(status)} />
      </Card>
    </div>
  );
}
