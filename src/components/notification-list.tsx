"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { markNotificationsRead } from "@/actions/member";
import { NOTIFICATIONS_KEY } from "@/components/notification-bell";
import { NotificationRow } from "@/components/notification-row";
import { Button } from "@/components/ui/button";
import type { NotificationItem } from "@/lib/queries";

export function NotificationList({ items, unread }: { items: NotificationItem[]; unread: number }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [pending, startTransition] = useTransition();

  const read = (id?: string) =>
    startTransition(async () => {
      await markNotificationsRead(id);
      void queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_KEY });
      router.refresh();
    });

  return (
    <>
      <div className="mb-4 flex min-h-touch flex-wrap items-center justify-between gap-4">
        <p className="m-0 text-muted" role="status">
          {unread === 0 ? "You’re all caught up." : `${unread} unread`}
        </p>
        {unread > 0 ? (
          <Button variant="outline" size="sm" disabled={pending} onClick={() => read()}>
            Mark all read
          </Button>
        ) : null}
      </div>
      <div className="overflow-hidden rounded-card border-2 border-line bg-surface">
        {items.map((item) => (
          <NotificationRow key={item.id} item={item} onRead={read} />
        ))}
      </div>
    </>
  );
}
