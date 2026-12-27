import Link from "next/link";

import { cn } from "@/lib/utils";

/** A row of views within one section: the parts of Content, or a list by status. */
export function SubTabs({
  label,
  tabs,
}: {
  label: string;
  tabs: { href: string; label: string; active: boolean }[];
}) {
  return (
    <nav aria-label={label} className="no-print mb-5 flex flex-wrap gap-2.5">
      {tabs.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          aria-current={tab.active ? "page" : undefined}
          className={cn(
            "min-h-touch rounded-full border-2 px-5 py-2.5 font-bold transition-colors",
            tab.active
              ? "border-accent bg-accent text-onaccent"
              : "border-line text-muted hover:bg-accent-soft",
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
