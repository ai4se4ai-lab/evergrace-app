import type { Metadata } from "next";
import Link from "next/link";

import { CatalogTable } from "@/components/admin/catalog-table";
import { ExportLinks } from "@/components/admin/export-links";
import { VideoSubTabs } from "@/components/admin/video-sub-tabs";
import { PlusIcon } from "@/components/icons";
import { buttonClass } from "@/components/ui/button";
import { Card, SectionHeading } from "@/components/ui/card";
import { requireStaffPage } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getAdminCatalog } from "@/lib/queries";

export const metadata: Metadata = { title: "Videos" };

export default async function AdminVideosPage() {
  await requireStaffPage();
  const [rows, levelCount] = await Promise.all([getAdminCatalog(), prisma.level.count()]);

  return (
    <div>
      <VideoSubTabs levelCount={levelCount} />

      <Card>
        <SectionHeading title={`Video catalog (${rows.length})`}>
          <div className="flex flex-wrap gap-3">
            <ExportLinks report="videos" />
            <Link href="/admin/videos/upload" className={buttonClass("primary", "sm")}>
              <PlusIcon /> Upload video
            </Link>
          </div>
        </SectionHeading>

        <CatalogTable rows={rows} />
      </Card>
    </div>
  );
}
