import type { Metadata } from "next";

import { ReadAloudHeading } from "@/components/preferences-provider";
import { TeamShowcase } from "@/components/team-showcase";
import { Eyebrow } from "@/components/ui/badge";
import { Poster } from "@/components/ui/poster";
import { aboutPillars } from "@/content/site";
import { prisma } from "@/lib/db";

export const metadata: Metadata = { title: "About us" };

// Reads content that only ever lives in Postgres, and the Docker build stage
// has no DATABASE_URL (see docs/DEPLOYMENT.md) — force SSR so `next build`
// doesn't try to prerender this page against a database that isn't there.
export const dynamic = "force-dynamic";

const PILLAR_WORD = ["Safe", "Clear", "Kind"];

export default async function AboutPage() {
  const team = await prisma.teamMember.findMany({ orderBy: { order: "asc" } });

  return (
    <main>
      <ReadAloudHeading text="About us" />

      <section className="mx-auto max-w-[900px] px-7 pb-5 pt-16 text-center">
        <Eyebrow>Our mission</Eyebrow>
        <h1 className="m-0 mb-5 mt-5 text-[2.9em] leading-[1.1] tracking-[-0.02em]">
          Martial arts that meet older adults exactly where they are.
        </h1>
        <p className="mx-auto max-w-[56ch] text-[1.3em] text-muted">
          We believe active aging is a right, not a privilege. We take the balance, focus, and
          confidence of traditional martial arts and rebuild them — gentle, safe, and accessible —
          for practicing at home at any ability.
        </p>
        <Poster
          src="/art/about.svg"
          alt="Five older adults, two of them on chairs, stretch their arms up together outdoors at sunrise."
          className="mt-10 aspect-video rounded-[20px] border-2 border-line"
        />
      </section>

      <section className="mx-auto max-w-[1100px] px-7 py-10">
        <div className="grid gap-[22px] md:grid-cols-3">
          {aboutPillars.map((pillar, index) => (
            <div
              key={pillar.title}
              className="overflow-hidden rounded-[18px] border-2 border-line bg-surface"
            >
              <Poster src={pillar.image} className="aspect-video" />
              <div className="p-[30px]">
                <div className="mb-1.5 text-[2.4em] font-bold text-accent">
                  {PILLAR_WORD[index] ?? pillar.title}
                </div>
                <p className="m-0 text-[1.1em] text-muted">{pillar.body}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-[1100px] px-7 pb-[90px] pt-10">
        <h2 className="m-0 mb-1.5 text-center text-[2.1em]">The people behind the practice</h2>
        <p className="mb-[34px] text-center text-[1.2em] text-muted">
          A team of instructors, nurses, designers, and researchers.
        </p>

        <TeamShowcase team={team} />
      </section>
    </main>
  );
}
