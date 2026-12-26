"use client";

import { useRouter } from "next/navigation";

import { BellIcon, PlayIcon } from "@/components/icons";
import { usePlanModal } from "@/components/plan-modal";
import { relativeTime } from "@/lib/domain";
import { lockLabel } from "@/lib/lock-copy";
import type { NotificationItem } from "@/lib/queries";
import { cn } from "@/lib/utils";

/** One notification, in the bell and on the full page. Opening it marks it read. */
export function NotificationRow({
  item,
  onRead,
}: {
  item: NotificationItem;
  onRead: (id: string) => void;
}) {
  const router = useRouter();
  const planModal = usePlanModal();
  const { video } = item;

  function open() {
    if (!item.read) onRead(item.id);
    if (!video) return;
    const href = `/library/${video.slug}`;
    if (video.lock?.reason === "PLAN") {
      planModal.open({ title: item.title, access: video.access, lock: video.lock, returnTo: href });
    } else {
      router.push(href);
    }
  }

  return (
    <button
      type="button"
      onClick={open}
      className={cn(
        "flex w-full items-start gap-3 border-b border-line px-4 py-3.5 text-left hover:bg-accent-soft",
        !item.read && "bg-accent-soft/50",
      )}
    >
      <span className="flex h-10 w-10 flex-none items-center justify-center rounded-[10px] bg-accent-soft text-accent">
        {video ? <PlayIcon size={20} /> : <BellIcon size={20} />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <strong className="text-[1.02em]">{item.title}</strong>
          {video ? (
            <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-[0.8em] font-bold text-accent-dark">
              {video.accessLabel}
            </span>
          ) : null}
        </span>
        <span className="mt-0.5 block whitespace-pre-line text-[0.95em] text-muted">
          {item.reason} · {relativeTime(new Date(item.createdAt))}
        </span>
        {video?.lock ? (
          <span className="mt-1 inline-block font-bold text-[0.9em] text-warn">
            <span aria-hidden>🔒</span> {lockLabel(video.lock)}
          </span>
        ) : null}
      </span>
      {!item.read ? (
        <span className="mt-1.5 h-2.5 w-2.5 flex-none rounded-full bg-accent">
          <span className="sr-only">Unread</span>
        </span>
      ) : null}
    </button>
  );
}
