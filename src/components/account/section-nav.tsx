"use client";

import { useEffect, useState } from "react";

import { cn } from "@/lib/utils";

/** Jumps between the parts of the account page, and shows which one is in view. */
export function SectionNav({ sections }: { sections: { id: string; label: string }[] }) {
  const [current, setCurrent] = useState(sections[0].id);

  useEffect(() => {
    function look() {
      const atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      const passed = sections.filter(({ id }) => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) < 200);
      // The last ones may be too short to reach the top: then the one asked for counts.
      const asked = sections.find(({ id }) => `#${id}` === location.hash && !passed.some((section) => section.id === id));
      setCurrent((atEnd ? (asked ?? sections.at(-1)) : passed.at(-1))?.id ?? sections[0].id);
    }
    look();
    window.addEventListener("scroll", look, { passive: true });
    window.addEventListener("hashchange", look);
    return () => {
      window.removeEventListener("scroll", look);
      window.removeEventListener("hashchange", look);
    };
  }, [sections]);

  return (
    <nav aria-label="On this page" className="mb-6 xl:sticky xl:top-[102px] xl:mb-0 xl:self-start">
      <ul role="list" className="m-0 flex list-none flex-wrap gap-2 p-0 xl:flex-col xl:gap-1">
        {sections.map(({ id, label }) => (
          <li key={id}>
            <a
              href={`#${id}`}
              aria-current={id === current ? "location" : undefined}
              className={cn(
                "flex min-h-touch items-center rounded-control border-2 px-4 py-2 font-semibold no-underline transition-colors xl:border-transparent",
                id === current ? "border-accent bg-accent-soft text-accent-dark" : "border-line text-fg hover:bg-accent-soft/60",
              )}
            >
              {label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
