import { CheckIcon } from "@/components/icons";
import { cn } from "@/lib/utils";

const STEPS = [
  { label: "Enter it", hint: "Type your new address" },
  { label: "Open our link", hint: "We email it to the new address" },
  { label: "Confirm", hint: "Your new address takes over" },
];

/** How an address changes, and how far along it is. `at` is the step to do now, from 0. */
export function EmailSteps({ at }: { at: number }) {
  return (
    <ol role="list" aria-label="How changing your address works" className="m-0 grid list-none gap-3 p-0 sm:grid-cols-3">
      {STEPS.map(({ label, hint }, index) => {
        const done = index < at;
        return (
          <li
            key={label}
            aria-current={index === at ? "step" : undefined}
            className="relative flex items-start gap-3 sm:block sm:text-center"
          >
            {index > 0 ? (
              <span
                aria-hidden
                className={cn(
                  "absolute hidden h-1 rounded-full sm:right-[calc(50%+26px)] sm:top-[17px] sm:block sm:w-[calc(100%-40px)]",
                  index <= at ? "bg-accent" : "bg-line",
                )}
              />
            ) : null}
            <span
              aria-hidden
              className={cn(
                "flex h-[38px] w-[38px] flex-none items-center justify-center rounded-full border-2 font-bold sm:mx-auto sm:mb-2",
                done ? "border-accent bg-accent-soft text-accent-dark"
                  : index === at ? "border-accent-dark bg-accent-dark text-surface"
                    : "border-line bg-surface text-muted",
              )}
            >
              {done ? <CheckIcon /> : index + 1}
            </span>
            <span>
              <strong className="block">{label}{done ? <span className="sr-only"> (done)</span> : null}</strong>
              <span className="block text-[0.92em] leading-snug text-muted">{hint}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** A letter on its way. Decorative. */
export function LetterArt({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 240 150" className={className} aria-hidden>
      <ellipse cx="120" cy="136" rx="92" ry="8" fill="var(--line)" />
      <circle cx="186" cy="40" r="22" fill="#f2b463" opacity=".85" />
      <path d="M8 96c18-10 30 8 48-2M4 72c12-7 20 5 32-1" fill="none" stroke="var(--accent)" strokeWidth="4" strokeLinecap="round" opacity=".45" />
      <g transform="rotate(-6 124 84)">
        <rect x="62" y="44" width="124" height="82" rx="10" fill="var(--surface)" stroke="var(--accent)" strokeWidth="4" />
        <path d="M66 52l58 42 58-42" fill="none" stroke="var(--accent)" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
        <path d="M66 120l40-38M182 120l-40-38" stroke="var(--accent)" strokeWidth="3" strokeLinecap="round" opacity=".4" />
      </g>
      <circle cx="178" cy="112" r="20" fill="var(--success)" />
      <path d="M169 112l7 7 12-14" fill="none" stroke="var(--surface)" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
