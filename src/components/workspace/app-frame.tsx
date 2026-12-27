"use client";

import { usePathname } from "next/navigation";
import { useState } from "react";

import { Slot } from "@/components/app-providers";
import { NavProgress } from "@/components/workspace/nav-progress";
import { Sidebar } from "@/components/workspace/sidebar";
import { TopBar } from "@/components/workspace/top-bar";
import type { Viewer } from "@/lib/auth";
import { areaOf } from "@/lib/navigation";
import { SIDEBAR_COOKIE } from "@/lib/sidebar";

/**
 * What goes around a page: the public header and footer, or, for signed-in
 * people, the workspace with its sidebar. It stays in place between pages, so
 * only the content changes.
 */
export function AppFrame({
  viewer,
  initiallyFolded,
  header,
  footer,
  children,
}: {
  viewer: Viewer | null;
  initiallyFolded: boolean;
  header: React.ReactNode;
  footer: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const area = areaOf(pathname, viewer?.role ?? null);
  const [folded, setFolded] = useState(initiallyFolded);

  function toggle() {
    document.cookie = `${SIDEBAR_COOKIE}=${folded ? "open" : "folded"}; path=/; max-age=31536000; samesite=lax`;
    setFolded(!folded);
  }

  if (!viewer || area === "site") {
    return (
      <>
        <NavProgress />
        <Slot>{header}</Slot>
        <div id="main">
          <Slot>{children}</Slot>
        </div>
        <Slot>{footer}</Slot>
      </>
    );
  }

  return (
    <div className="lg:flex">
      <NavProgress />
      <Sidebar area={area} viewer={viewer} folded={folded} />
      <div className="flex min-h-screen min-w-0 flex-1 flex-col print:block">
        <TopBar area={area} viewer={viewer} folded={folded} onToggleSidebar={toggle} />
        <div id="main" className="flex-1">
          {/* A new key per page plays the entrance once for each. */}
          <div key={pathname} className="animate-page">
            <Slot>{children}</Slot>
          </div>
        </div>
        {area === "member" ? (
          <footer className="no-print border-t border-line px-7 py-4 text-[0.9em] text-muted">
            Always talk to your doctor before starting a new exercise programme.
          </footer>
        ) : null}
      </div>
    </div>
  );
}
