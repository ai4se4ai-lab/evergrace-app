"use client";

import { useState } from "react";

import { cn } from "@/lib/utils";

/**
 * Someone's picture, or their initials in a circle. The name is always written
 * beside it, so it is decorative.
 */
export function Avatar({ name, src, className }: { name: string; src?: string | null; className?: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  const words = name.trim().split(/\s+/);
  const letters = [words[0], words.length > 1 ? words[words.length - 1] : ""].map((word) => [...word][0] ?? "");
  return (
    <span
      aria-hidden
      className={cn(
        "flex h-9 w-9 flex-none items-center justify-center overflow-hidden rounded-full bg-accent-soft text-[15px] font-bold uppercase leading-none text-accent-dark",
        className,
      )}
    >
      {src && src !== broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="h-full w-full object-cover" onError={() => setBroken(src)} />
      ) : (
        letters.join("")
      )}
    </span>
  );
}
