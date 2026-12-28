"use client";

import * as Dialog from "@radix-ui/react-dialog";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import {
  BellIcon, BookIcon, CalendarIcon, ChartIcon, DocumentIcon, FeedbackIcon, GridIcon, HeartIcon, InfoIcon, MegaphoneIcon, MenuIcon, PeopleIcon,
  PersonIcon, PulseIcon, ShieldIcon, SlidersIcon, VideoIcon,
} from "@/components/icons";
import { LogoMark } from "@/components/logo";
import { ManagePlanButton } from "@/components/manage-plan-button";
import { ThemeSwitch } from "@/components/theme-switch";
import type { Viewer } from "@/lib/auth";
import { PLAN_LABEL, TRACK_LABEL } from "@/lib/domain";
import { ADMIN_NAV, isCurrent, MEMBER_NAV, type NavIcon } from "@/lib/navigation";
import { cn } from "@/lib/utils";

const ICON: Record<NavIcon, typeof GridIcon> = {
  overview: GridIcon, reports: ChartIcon, video: VideoIcon, content: DocumentIcon, megaphone: MegaphoneIcon,
  calendar: CalendarIcon, members: PeopleIcon, staff: ShieldIcon, activity: PulseIcon, settings: SlidersIcon, bell: BellIcon,
  feedback: FeedbackIcon, account: PersonIcon, heart: HeartIcon, journal: BookIcon, info: InfoIcon,
};

type Props = { area: "member" | "admin"; viewer: Viewer };

/** Beside the page on wide screens; behind the Menu button on others. */
export function Sidebar({ folded, ...props }: Props & { folded: boolean }) {
  return (
    <aside
      className={cn(
        "no-print sticky top-0 hidden h-screen flex-none flex-col overflow-y-auto border-r-2 border-line bg-surface transition-[width] duration-200 lg:flex",
        folded ? "w-[84px]" : "w-[min(17rem,30vw)]",
      )}
    >
      <Contents {...props} folded={folded} />
    </aside>
  );
}

export function MenuDrawer(props: Props) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger className="flex h-[52px] w-[52px] flex-none items-center justify-center rounded-xl border-2 border-line hover:bg-accent-soft lg:hidden">
        <MenuIcon />
        <span className="sr-only">Menu</span>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="animate-fade fixed inset-0 z-50 bg-black/45 lg:hidden" />
        <Dialog.Content
          aria-describedby={undefined}
          className="animate-drawer fixed inset-y-0 left-0 z-50 flex w-[340px] max-w-[88vw] flex-col overflow-y-auto border-r-2 border-line bg-surface lg:hidden"
        >
          <Dialog.Title className="sr-only">Menu</Dialog.Title>
          <Contents {...props} folded={false} />
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line p-4">
            <ThemeSwitch />
            <Dialog.Close className="min-h-touch rounded-control px-3 font-bold text-accent-dark hover:bg-accent-soft">
              Close
            </Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Contents({ area, viewer, folded }: Props & { folded: boolean }) {
  const pathname = usePathname();
  const admin = area === "admin";

  return (
    <>
      <Link
        href="/"
        className={cn("flex min-h-[78px] flex-none items-center gap-3 px-5 no-underline", folded && "justify-center px-0")}
      >
        <LogoMark />
        <span className={cn("min-w-0 leading-tight", folded && "sr-only")}>
          <span className="block font-display text-[1.2em] font-extrabold text-fg">EverGrace</span>
          {admin ? <span className="block text-[0.85em] font-semibold text-muted">Admin console</span> : null}
        </span>
      </Link>

      <nav aria-label={admin ? "Admin sections" : "Main"} className="flex-1 px-3 pb-4">
        {(admin ? ADMIN_NAV : MEMBER_NAV).map((group) => (
          <div key={group.label} className={cn("mt-4 first:mt-1", folded && "border-t border-line pt-3 first:border-0")}>
            <p className={cn("m-0 mb-1 px-3 text-[0.82em] font-bold text-muted", folded && "sr-only")}>{group.label}</p>
            <ul role="list" className="m-0 flex list-none flex-col gap-0.5 p-0">
              {group.items.map(({ href, label, icon }) => {
                const active = isCurrent(pathname, href);
                const Icon = ICON[icon];
                return (
                  <li key={href}>
                    <Link
                      href={href}
                      aria-current={active ? "page" : undefined}
                      title={folded ? label : undefined}
                      className={cn(
                        "relative flex min-h-[46px] items-center gap-3 rounded-control px-3 py-2 font-semibold transition-colors",
                        "before:absolute before:inset-y-2 before:left-0 before:w-1 before:rounded-full before:bg-accent before:transition-transform",
                        folded && "justify-center px-0",
                        active
                          ? "bg-accent-soft text-accent-dark before:scale-y-100"
                          : "text-fg before:scale-y-0 hover:bg-accent-soft/60",
                      )}
                    >
                      <Icon size={22} className="flex-none" />
                      <span className={cn("min-w-0", folded && "sr-only")}>{label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className={cn("border-t border-line p-4", folded && "hidden")}>
        {admin ? (
          <SwitchLink href="/dashboard">See the member side</SwitchLink>
        ) : viewer.role === "ADMIN" ? (
          <SwitchLink href="/admin">Back to the admin console</SwitchLink>
        ) : (
          <>
            <p className="m-0 font-bold">{PLAN_LABEL[viewer.plan]} plan</p>
            {viewer.track ? (
              <p className="m-0 mt-0.5 text-[0.95em] text-muted">Your track: {TRACK_LABEL[viewer.track]}</p>
            ) : null}
            {viewer.plan !== "PREMIUM" ? (
              <ManagePlanButton label="Change plan" variant="outline" size="sm" className="mt-3 w-full" />
            ) : null}
          </>
        )}
      </div>
    </>
  );
}

function SwitchLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="flex min-h-touch items-center justify-center rounded-control border-2 border-line px-3 py-2 text-center font-bold text-fg transition-colors hover:bg-accent-soft"
    >
      {children}
    </Link>
  );
}
