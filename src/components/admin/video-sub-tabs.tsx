"use client";

import { usePathname } from "next/navigation";

import { SubTabs } from "@/components/admin/sub-tabs";

export function VideoSubTabs({ levelCount }: { levelCount: number }) {
  const pathname = usePathname();
  const onLevels = pathname.startsWith("/admin/videos/levels");

  return (
    <SubTabs
      label="Video sections"
      tabs={[
        { href: "/admin/videos", label: "Catalog", active: !onLevels },
        {
          href: "/admin/videos/levels",
          label: `Skill levels (${levelCount})`,
          active: onLevels,
        },
      ]}
    />
  );
}
