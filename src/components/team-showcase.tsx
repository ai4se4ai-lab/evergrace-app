"use client";

import { useEffect, useState } from "react";

import { ChevronLeftIcon, ChevronRightIcon, PauseIcon, PlayIcon } from "@/components/icons";
import { Poster } from "@/components/ui/poster";
import { usePrefersReducedMotion } from "@/lib/use-reduced-motion";
import { cn } from "@/lib/utils";

/** Long enough to read a whole profile without hurrying. */
const AUTOPLAY_MS = 12_000;

export type TeamProfile = {
  id: string;
  name: string;
  role: string;
  position: string;
  bio: string;
  background: string;
  focus: string;
  initials: string;
  photoUrl: string | null;
};

/**
 * The team as a slide show. Pointing at someone (or tapping, or tabbing to
 * them) brings their name in from the left and their details from the right.
 *
 * All slides share one grid cell, so the stage is always as tall as the longest
 * and the page never jumps.
 */
export function TeamShowcase({ team }: { team: TeamProfile[] }) {
  const [index, setIndex] = useState(0);
  const [stopped, setStopped] = useState(false);
  const [held, setHeld] = useState(false);
  const reducedMotion = usePrefersReducedMotion();
  const playing = !stopped && !reducedMotion && team.length > 1;

  useEffect(() => {
    if (!playing || held) return undefined;
    const timer = setTimeout(() => setIndex((i) => (i + 1) % team.length), AUTOPLAY_MS);
    return () => clearTimeout(timer);
  }, [playing, held, index, team.length]);

  if (team.length === 0) return null;

  /** A deliberate choice: stay on this person. */
  function choose(next: number) {
    setStopped(true);
    setIndex((next + team.length) % team.length);
  }

  return (
    <div
      role="group"
      aria-roledescription="carousel"
      aria-label="Our team"
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <ul role="list" className="m-0 mb-5 flex list-none gap-2 overflow-x-auto p-1.5 lg:flex-wrap lg:justify-center">
        {team.map((member, i) => (
          <li key={member.id} className="flex-none">
            <button
              type="button"
              aria-pressed={i === index}
              onMouseEnter={() => setIndex(i)}
              onFocus={() => setIndex(i)}
              onClick={() => choose(i)}
              className={cn(
                "flex w-[132px] flex-col items-center gap-2 rounded-card border-2 px-2 py-3 transition duration-300",
                i === index
                  ? "-translate-y-1 border-accent bg-surface"
                  : "border-transparent bg-transparent hover:border-line",
              )}
            >
              <Portrait member={member} className="h-16 w-16 text-[1.2em]" />
              <span className="font-semibold leading-tight">{member.name}</span>
            </button>
          </li>
        ))}
      </ul>

      <div className="relative grid grid-cols-1 overflow-hidden rounded-[24px] border-2 border-line bg-surface shadow-[0_12px_40px_rgba(0,0,0,.08)]">
        <div
          aria-hidden
          className="pointer-events-none absolute left-1/2 top-1/2 hidden h-[560px] w-[560px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent-soft lg:block"
        />
        {team.map((member, i) => (
          <Slide key={member.id} member={member} active={i === index} />
        ))}
      </div>

      <div className="mt-5 flex justify-center gap-3">
        <Control label="Previous person" onClick={() => choose(index - 1)}>
          <ChevronLeftIcon />
        </Control>
        {reducedMotion ? null : (
          <Control
            label={playing ? "Pause slide show" : "Play slide show"}
            onClick={() => setStopped(playing)}
          >
            {playing ? <PauseIcon /> : <PlayIcon />}
          </Control>
        )}
        <Control label="Next person" onClick={() => choose(index + 1)}>
          <ChevronRightIcon size={24} />
        </Control>
      </div>
    </div>
  );
}

function Slide({ member, active }: { member: TeamProfile; active: boolean }) {
  const details = [
    ["At EverGrace", member.bio],
    ["Background", member.background],
    ["Expertise", member.focus],
  ].filter(([, text]) => text);

  // `invisible` also hides the other slides from the keyboard and screen readers.
  // The last person leaves quickly, before the next arrives, so text never overlaps.
  const move = cn(
    "transition-all ease-out motion-reduce:transition-none",
    active ? "delay-150 duration-500" : "invisible opacity-0 duration-150",
  );

  return (
    <div
      aria-hidden={!active}
      className={cn(
        "relative col-start-1 row-start-1 grid grid-cols-1 items-center gap-7 px-7 py-9 lg:grid-cols-[1fr_auto_1fr] lg:gap-10 lg:px-11 lg:py-12",
        !active && "pointer-events-none",
      )}
    >
      <div className={cn("text-center lg:text-right", move, !active && "-translate-x-24")}>
        <h3 className="m-0 mb-2 text-[2.3em] leading-[1.05] tracking-[-0.01em]">{member.name}</h3>
        <div className="text-[1.15em] font-semibold text-accent-dark">{member.role}</div>
        {member.position ? <p className="m-0 mt-2 text-muted">{member.position}</p> : null}
      </div>

      <Portrait
        member={member}
        large
        className={cn(
          "order-first mx-auto h-40 w-40 text-[3em] lg:order-none lg:h-60 lg:w-60 lg:text-[4.4em]",
          move,
          !active && "scale-75",
        )}
      />

      <dl className={cn("m-0 grid gap-4", move, !active && "translate-x-24")}>
        {details.map(([term, text]) => (
          <div key={term}>
            <dt className="font-bold text-accent-dark">{term}</dt>
            <dd className="m-0 text-[1.05em]">{text}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function Portrait({
  member,
  large = false,
  className,
}: {
  member: TeamProfile;
  large?: boolean;
  className?: string;
}) {
  return (
    <Poster
      src={member.photoUrl}
      // A drawing stands for their field, and is not a portrait.
      alt={large && !member.photoUrl?.startsWith("/art/") ? `Portrait of ${member.name}` : ""}
      className={cn(
        "flex flex-none items-center justify-center rounded-full",
        large && "border-[6px] border-surface shadow-[0_10px_34px_rgba(0,0,0,.18)]",
        className,
      )}
    >
      {member.photoUrl ? null : (
        <span
          aria-hidden
          className="absolute inset-0 flex items-center justify-center bg-accent-dark font-display font-extrabold text-surface"
        >
          {member.initials || member.name.slice(0, 2).toUpperCase()}
        </span>
      )}
    </Poster>
  );
}

function Control({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="flex h-[52px] w-[52px] items-center justify-center rounded-full border-2 border-line bg-surface text-fg"
    >
      {children}
    </button>
  );
}
