"use client";

import * as Popover from "@radix-ui/react-popover";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { BellIcon } from "@/components/icons";
import { NotificationRow } from "@/components/notification-row";
import type { NotificationItem } from "@/lib/queries";

type Payload = { items: NotificationItem[]; unread: number };
export const NOTIFICATIONS_KEY = ["notifications"];

async function request(init?: RequestInit): Promise<Payload> {
  const response = await fetch("/api/notifications", init);
  if (!response.ok) throw new Error("Could not load notifications");
  return response.json();
}

/**
 * Header bell with unread badge (spec §6.8). New items arrive over server-sent
 * events; the slow poll covers networks that block long-lived connections.
 */
export function NotificationBell() {
  const queryClient = useQueryClient();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  const { data } = useQuery<Payload>({
    queryKey: NOTIFICATIONS_KEY,
    queryFn: () => request(),
    refetchInterval: 120_000,
  });

  useEffect(() => {
    const source = new EventSource("/api/notifications/stream");
    const refresh = () => void queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_KEY });
    source.addEventListener("update", refresh);
    // After a dropped connection, fetch whatever arrived in between.
    let opened = false;
    source.onopen = () => {
      if (opened) refresh();
      opened = true;
    };
    return () => source.close();
  }, [queryClient]);

  // Following a notification leaves the panel over the new page otherwise.
  useEffect(() => setOpen(false), [pathname]);

  const markRead = useMutation({
    mutationFn: (id?: string) =>
      request({
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      }),
    onSuccess: (fresh) => queryClient.setQueryData(NOTIFICATIONS_KEY, fresh),
  });

  const items = data?.items ?? [];
  const unread = data?.unread ?? 0;

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        className="relative flex h-[52px] w-[52px] flex-none items-center justify-center rounded-xl border-2 border-line text-fg hover:bg-accent-soft"
      >
        <BellIcon />
        <span className="sr-only">{unread > 0 ? `Notifications (${unread} unread)` : "Notifications"}</span>
        {unread > 0 ? (
          <span aria-hidden className="absolute -right-1.5 -top-1.5 flex h-[22px] min-w-[22px] items-center justify-center rounded-full border-2 border-surface bg-[#b03a26] px-1.5 text-[0.78em] font-extrabold text-white">
            {unread > 99 ? "99+" : unread}
          </span>
        ) : null}
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={12}
          aria-label="Notifications"
          className="z-[60] w-[400px] max-w-[calc(100vw-32px)] overflow-hidden rounded-card border-2 border-line bg-surface shadow-modal"
        >
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <strong className="text-[1.2em]">Notifications</strong>
            {unread > 0 ? (
              <button
                type="button"
                onClick={() => markRead.mutate(undefined)}
                disabled={markRead.isPending}
                className="font-bold text-[0.95em] text-accent-dark hover:underline"
              >
                Mark all read
              </button>
            ) : null}
          </div>

          <div className="max-h-[60vh] overflow-y-auto">
            {items.length === 0 ? (
              <p className="m-0 px-5 py-8 text-center text-muted">
                Nothing new yet. Follow a skill, master, or level and we’ll tell you when matching
                videos arrive.
              </p>
            ) : (
              items.map((item) => (
                <NotificationRow key={item.id} item={item} onRead={(id) => markRead.mutate(id)} />
              ))
            )}
          </div>
          <Link
            href="/notifications"
            className="block px-5 py-3.5 text-center font-bold text-accent-dark hover:bg-accent-soft"
          >
            See all notifications
          </Link>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
