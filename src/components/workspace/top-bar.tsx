"use client";

import * as Popover from "@radix-ui/react-popover";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { signOut } from "@/actions/auth";
import { AccessibilityPanel } from "@/components/accessibility-panel";
import { ChevronRightIcon, PanelIcon, PlusIcon } from "@/components/icons";
import { NotificationBell } from "@/components/notification-bell";
import { ThemeSwitch } from "@/components/theme-switch";
import { Avatar } from "@/components/ui/avatar";
import { buttonClass } from "@/components/ui/button";
import { QuickSearch } from "@/components/workspace/quick-search";
import { MenuDrawer } from "@/components/workspace/sidebar";
import type { Viewer } from "@/lib/auth";
import { PLAN_LABEL } from "@/lib/domain";
import { trailOf } from "@/lib/navigation";
import { cn } from "@/lib/utils";

type Area = "member" | "admin";

export function TopBar({
  area,
  viewer,
  folded,
  onToggleSidebar,
}: {
  area: Area;
  viewer: Viewer;
  folded: boolean;
  onToggleSidebar: () => void;
}) {
  const pathname = usePathname();
  const trail = trailOf(pathname, area);

  return (
    <header className="no-print sticky top-0 z-40 flex min-h-[78px] items-center gap-[6px] border-b-2 border-line bg-surface px-[10px] py-2.5 sm:gap-3 sm:px-5">
      <MenuDrawer area={area} viewer={viewer} />
      <button
        type="button"
        onClick={onToggleSidebar}
        aria-expanded={!folded}
        className="hidden h-11 w-11 flex-none items-center justify-center rounded-control text-muted transition-colors hover:bg-accent-soft hover:text-fg lg:flex"
      >
        <PanelIcon />
        <span className="sr-only">Sidebar</span>
      </button>

      <nav aria-label="You are here" className="min-w-0 flex-1">
        <ol role="list" className="m-0 hidden list-none items-center gap-1.5 overflow-hidden whitespace-nowrap p-0 md:flex">
          {trail.map(({ href, label }, index) => {
            const last = index === trail.length - 1;
            return (
              <li key={`${href}-${label}`} className={cn("flex items-center gap-1.5", last && "min-w-0")}>
                {index > 0 ? <ChevronRightIcon size={14} className="flex-none text-muted" /> : null}
                {last ? (
                  <span aria-current="page" className="truncate font-bold">{label}</span>
                ) : (
                  <Link href={href} className="rounded px-0.5 font-semibold text-muted hover:text-accent-dark hover:underline">
                    {label}
                  </Link>
                )}
              </li>
            );
          })}
        </ol>
      </nav>

      <QuickSearch area={area} role={viewer.role} />
      {area === "admin" ? <CreateMenu /> : null}
      <div className="hidden md:block">
        <ThemeSwitch />
      </div>
      <NotificationBell />
      <AccessibilityPanel compact />
      <UserMenu area={area} viewer={viewer} />
    </header>
  );
}

const menuItem =
  "flex min-h-touch w-full items-center rounded-control px-3 py-2 text-left font-semibold text-fg transition-colors hover:bg-accent-soft";
const panel = "animate-fadeup z-[60] max-w-[calc(100vw-24px)] rounded-card border-2 border-line bg-surface p-2 shadow-modal";

/** Closes when the page changes, which following one of its links does. */
function useMenu() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);
  return { open, onOpenChange: setOpen };
}

function CreateMenu() {
  return (
    <Popover.Root {...useMenu()}>
      <Popover.Trigger className={buttonClass("outline", "md", "hidden h-[52px] flex-none px-3.5 py-0 sm:inline-flex")}>
        <PlusIcon />
        <span className="sr-only xl:not-sr-only">Create</span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={10} aria-label="Create" className={cn(panel, "w-[260px]")}>
          <Link href="/admin/videos/upload" className={menuItem}>Upload a video</Link>
          <Link href="/admin/calendar?new=1" className={menuItem}>Schedule a class or event</Link>
          <Link href="/admin/content/blog/new" className={menuItem}>Write a post</Link>
          <Link href="/admin/announcements" className={menuItem}>Send an announcement</Link>
          <Link href="/admin/staff" className={menuItem}>Invite a colleague</Link>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function UserMenu({ area, viewer }: { area: Area; viewer: Viewer }) {
  const name = viewer.name ?? viewer.email;
  return (
    <Popover.Root {...useMenu()}>
      <Popover.Trigger className="flex h-[52px] w-[52px] flex-none items-center justify-center rounded-full transition-opacity hover:opacity-85">
        <Avatar name={name} src={viewer.avatar} className="h-11 w-11" />
        <span className="sr-only">Your menu</span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={10} aria-label="Your menu" className={cn(panel, "w-[290px]")}>
          <div className="mb-1 border-b border-line px-3 pb-3 pt-2">
            <strong className="block break-words">{name}</strong>
            {viewer.username ? <span className="block text-[0.92em] font-semibold">@{viewer.username}</span> : null}
            <span className="block break-words text-[0.92em] text-muted">{viewer.email}</span>
            <span className="block text-[0.92em] text-muted">
              {viewer.role === "ADMIN" ? "EverGrace staff" : `${PLAN_LABEL[viewer.plan]} plan`}
            </span>
          </div>
          <Link href={viewer.role === "ADMIN" ? "/admin/account" : "/account"} className={menuItem}>Account</Link>
          {viewer.role === "ADMIN" ? (
            area === "admin" ? (
              <Link href="/dashboard" className={menuItem}>See the member side</Link>
            ) : (
              <Link href="/admin" className={menuItem}>Admin console</Link>
            )
          ) : null}
          <form action={signOut} className="mt-1 border-t border-line pt-1">
            <button type="submit" className={menuItem}>Sign out</button>
          </form>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
