"use client";

import { usePathname } from "next/navigation";

import { ADMIN_NAV, currentItem } from "@/lib/navigation";

/** The page heading, from the same list as the sidebar so the two always agree. */
export function SectionTitle() {
  const item = currentItem(ADMIN_NAV, usePathname());
  return (
    <div className="no-print mb-6">
      <h1 className="m-0 text-[2em] leading-tight">{item?.label ?? "Admin console"}</h1>
      {item ? <p className="m-0 mt-1 text-[1.05em] text-muted">{item.description}</p> : null}
    </div>
  );
}
