import Link from "next/link";

/** A labelled bar that leads to what it counts. The number is always written out. */
export function Meter({
  label,
  value,
  percent,
  href,
}: {
  label: string;
  value: string;
  percent: number;
  href: string;
}) {
  return (
    <Link href={href} className="-mx-2 block rounded-control px-2 py-2 text-fg transition-colors hover:bg-accent-soft">
      <span className="mb-1.5 flex justify-between gap-4">
        <span className="min-w-0 font-semibold">{label}</span>
        <span className="flex-none text-muted">{value}</span>
      </span>
      <span aria-hidden className="block h-2 overflow-hidden rounded-full bg-line">
        <span className="block h-full rounded-full bg-accent" style={{ width: `${percent}%` }} />
      </span>
    </Link>
  );
}
