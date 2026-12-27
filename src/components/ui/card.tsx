import Link from "next/link";
import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

export function Card({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("rounded-[20px] border-2 border-line bg-surface p-5 sm:p-7", className)}
      {...props}
    />
  );
}

export function StatCard({
  label,
  value,
  unit,
  hint,
  icon,
  href,
}: {
  label: string;
  value: string | number;
  unit?: string;
  /** What to make of the number, such as how it compares with last week. */
  hint?: string;
  icon?: React.ReactNode;
  /** Where the number comes from. Makes the whole card a link. */
  href?: string;
}) {
  const body = (
    <>
      <div className={cn("mb-2 font-semibold text-muted", icon ? "pr-11" : null)}>{label}</div>
      {icon ? (
        <span className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-control bg-accent-soft text-accent-dark">
          {icon}
        </span>
      ) : null}
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className="font-display text-[2.4em] font-bold leading-none">{value}</span>
        {unit ? <span className="text-muted">{unit}</span> : null}
      </div>
      {hint ? <p className="m-0 mt-2 text-[0.95em] text-muted">{hint}</p> : null}
    </>
  );
  const box = "relative block rounded-[18px] border-2 border-line bg-surface p-5 text-fg";

  return href ? (
    <Link href={href} className={cn(box, "transition-colors hover:border-accent")}>
      {body}
    </Link>
  ) : (
    <div className={box}>{body}</div>
  );
}

export function SectionHeading({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-baseline justify-between gap-4">
      <div>
        <h2 className="m-0 text-[1.4em]">{title}</h2>
        {description ? <p className="m-0 mt-1 text-muted">{description}</p> : null}
      </div>
      {children}
    </div>
  );
}

/** Hatched stand-in wherever production photography or video art will go. */
export function PlaceholderArt({
  label,
  className,
  children,
}: {
  label?: string;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <div
      className={cn("placeholder-art relative flex items-center justify-center", className)}
      aria-hidden={!label}
    >
      {children}
      {label ? <span className="hatch-label absolute bottom-4 left-4">{label}</span> : null}
    </div>
  );
}
