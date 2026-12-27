import { cn } from "@/lib/utils";

/** Initials in a circle. The name is always written beside it, so it is decorative. */
export function Avatar({ name, className }: { name: string; className?: string }) {
  const words = name.trim().split(/\s+/);
  const letters = [words[0], words.length > 1 ? words[words.length - 1] : ""].map((word) => [...word][0] ?? "");
  return (
    <span
      aria-hidden
      className={cn(
        "flex h-9 w-9 flex-none items-center justify-center rounded-full bg-accent-soft text-[15px] font-bold uppercase leading-none text-accent-dark",
        className,
      )}
    >
      {letters.join("")}
    </span>
  );
}
