"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { SearchIcon } from "@/components/icons";
import { announceNavigation } from "@/components/workspace/nav-progress";
import { destinations } from "@/lib/navigation";
import type { SearchGroup } from "@/lib/search";
import { cn } from "@/lib/utils";

const optionId = (index: number) => `quick-search-${index}`;

/** One box that opens any page, video, post or (for staff) member. Ctrl K or ⌘K. */
export function QuickSearch({ area, role }: { area: "member" | "admin"; role: "MEMBER" | "ADMIN" }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // The post editor uses the same keys to insert a link, and handles them first.
      if (event.defaultPrevented || event.key.toLowerCase() !== "k" || event.altKey || event.shiftKey) return;
      if (!(event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
      setOpen(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger className="flex h-[52px] w-[52px] flex-none items-center justify-center gap-2.5 rounded-xl border-2 border-line text-muted transition-colors hover:bg-accent-soft xl:w-[250px] xl:justify-start xl:px-4">
        <SearchIcon className="flex-none" />
        <span className="sr-only xl:not-sr-only xl:flex-1 xl:truncate xl:text-left">Search</span>
        <kbd aria-hidden className="hidden rounded border border-line px-1.5 py-0.5 font-body text-[13px] xl:block">Ctrl K</kbd>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="animate-fade fixed inset-0 z-[70] bg-black/45" />
        <Dialog.Content
          aria-describedby={undefined}
          className="animate-fadeup fixed inset-x-3 top-[8vh] z-[70] mx-auto flex max-h-[80vh] max-w-[640px] flex-col overflow-hidden rounded-modal border-2 border-line bg-surface shadow-modal"
        >
          <Dialog.Title className="sr-only">Search EverGrace</Dialog.Title>
          <SearchBox area={area} role={role} close={() => setOpen(false)} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function SearchBox({ area, role, close }: { area: "member" | "admin"; role: "MEMBER" | "ADMIN"; close: () => void }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [asked, setAsked] = useState("");
  const [active, setActive] = useState(0);

  // Ask once typing pauses, not on every letter.
  useEffect(() => {
    const timer = setTimeout(() => setAsked(text.trim()), 180);
    return () => clearTimeout(timer);
  }, [text]);

  const found = useQuery<{ groups: SearchGroup[] }>({
    queryKey: ["quick-search", area, asked],
    queryFn: async ({ signal }) => {
      const response = await fetch(`/api/search?area=${area}&q=${encodeURIComponent(asked)}`, { signal });
      if (!response.ok) throw new Error("Search failed");
      return response.json();
    },
    enabled: asked.length >= 2,
    placeholderData: keepPreviousData,
    retry: 1,
  });

  const typed = text.trim().toLowerCase();
  const groups = useMemo(() => {
    const pages = destinations(role).filter(({ label, hint }) => `${label} ${hint}`.toLowerCase().includes(typed));
    return [
      { label: "Pages", hits: pages.slice(0, typed ? 5 : 8) },
      ...(typed.length >= 2 ? (found.data?.groups ?? []) : []),
    ].filter((group) => group.hits.length > 0);
  }, [found.data, role, typed]);
  const hits = groups.flatMap((group) => group.hits);
  const chosen = Math.min(active, hits.length - 1);
  const settling = typed.length >= 2 && (found.isFetching || asked.toLowerCase() !== typed);

  function go(href: string) {
    close();
    if (href.split("#")[0] !== location.pathname) announceNavigation();
    router.push(href);
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.nativeEvent.isComposing || hits.length === 0) return;
    const move = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (move) {
      event.preventDefault();
      const next = (chosen + move + hits.length) % hits.length;
      setActive(next);
      document.getElementById(optionId(next))?.scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter") {
      event.preventDefault();
      go(hits[chosen].href);
    }
  }

  let index = -1;
  return (
    <>
      <div className="flex items-center gap-3 border-b-2 border-line px-5">
        <SearchIcon className="flex-none text-muted" />
        <input
          role="combobox"
          aria-expanded={hits.length > 0}
          aria-controls="quick-search-results"
          aria-activedescendant={hits.length > 0 ? optionId(chosen) : undefined}
          aria-autocomplete="list"
          aria-label="Search EverGrace"
          autoComplete="off"
          maxLength={80}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          placeholder={area === "admin" ? "A member, video, class, post or page" : "A video, post or page"}
          className="min-h-[62px] w-full min-w-0 border-0 bg-transparent text-[1.1em] outline-none placeholder:text-muted focus-visible:outline-none"
        />
        <Dialog.Close className="min-h-touch flex-none rounded-control px-2 font-bold text-accent-dark hover:bg-accent-soft">
          Close
        </Dialog.Close>
      </div>

      <div id="quick-search-results" role="listbox" aria-label="Results" className="overflow-y-auto p-2">
        {groups.map((group) => (
          <div key={group.label} role="group" aria-label={group.label}>
            <p aria-hidden className="m-0 px-3 pb-1 pt-3 text-[0.85em] font-bold text-muted">{group.label}</p>
            {group.hits.map((hit) => {
              index += 1;
              const at = index;
              return (
                <div
                  key={hit.href}
                  id={optionId(at)}
                  role="option"
                  aria-selected={at === chosen}
                  onMouseMove={() => setActive(at)}
                  onClick={() => go(hit.href)}
                  className={cn(
                    "min-h-touch cursor-pointer rounded-control px-3 py-2",
                    at === chosen && "bg-accent-soft",
                  )}
                >
                  <span className="block font-bold">{hit.label}</span>
                  <span className="block text-[0.92em] text-muted">{hit.hint}</span>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <p role="status" className="m-0 px-5 pb-4 pt-1 text-[0.95em] text-muted">
        {found.isError && typed.length >= 2
          ? "Search isn’t answering just now. You can still open a page above."
          : settling
            ? "Searching…"
            : hits.length === 0
              ? `Nothing matches “${text.trim()}”. Try a shorter word.`
              : ""}
      </p>
    </>
  );
}
