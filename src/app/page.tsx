import Image from "next/image";
import Link from "next/link";

import { FeatureCarousel } from "@/components/feature-carousel";
import { ReadAloudHeading } from "@/components/preferences-provider";
import { ButtonLink } from "@/components/ui/button";
import { Eyebrow } from "@/components/ui/badge";
import { Poster } from "@/components/ui/poster";
import { features, site, testimonials } from "@/content/site";
import { categoryArt } from "@/lib/art";
import { prisma } from "@/lib/db";

// Reads content that only ever lives in Postgres, and the Docker build stage
// has no DATABASE_URL (see docs/DEPLOYMENT.md) — force SSR so `next build`
// doesn't try to prerender this page against a database that isn't there.
export const dynamic = "force-dynamic";

export default async function LandingPage({
  searchParams,
}: {
  searchParams: Promise<{ deleted?: string }>;
}) {
  const { deleted } = await searchParams;
  const categories = await prisma.category.findMany({ orderBy: { name: "asc" } });

  return (
    <main>
      <ReadAloudHeading text="Move with confidence, at your own pace." />

      {deleted ? (
        <p role="status" className="shell m-0 pt-8 text-[1.15em] font-semibold">
          Your account and everything in it has been deleted. Thank you for practising with us.
        </p>
      ) : null}

      {/* Hero */}
      <section className="shell grid items-center gap-14 pb-12 pt-[72px] lg:grid-cols-[1.05fr_0.95fr]">
        <div className="animate-fadeup">
          <Eyebrow>{site.tagline}</Eyebrow>
          <h1 className="mb-5 mt-[22px] text-[length:min(3.3em,13vw)] leading-[1.08] tracking-[-0.02em]">
            Move with confidence, at your own pace.
          </h1>
          <p className="mb-[34px] max-w-[34ch] text-[1.35em] text-muted">
            Balance, breathing, and safe self-defense — taught slowly and clearly, designed for
            older adults practicing at home.
          </p>
          <div className="flex flex-wrap gap-4">
            <ButtonLink href="/onboarding" size="hero">
              Begin — it’s free
            </ButtonLink>
            <ButtonLink href="/library" variant="outline" size="hero">
              Browse videos
            </ButtonLink>
          </div>
          <p className="mt-6 text-[1.05em] text-muted">
            Already have an account?{" "}
            <Link
              href="/login"
              className="font-bold text-accent-dark underline underline-offset-[3px]"
            >
              Log in here
            </Link>{" "}
            — no passwords to remember.
          </p>
        </div>

        <Image
          src="/hero.svg"
          alt="An older woman with silver hair sits tall on a chair at sunrise, arms open wide, breathing in."
          width={800}
          height={600}
          priority
          unoptimized
          className="h-auto w-full rounded-[20px] border-2 border-line"
        />
      </section>

      <FeatureCarousel features={features} />

      {/* Testimonials */}
      <section className="shell pb-10 pt-14">
        <h2 className="mx-auto mb-11 max-w-[20ch] text-center font-display text-[3em] font-extrabold leading-[1.08] tracking-[-0.01em]">
          Members are enjoying happier, steadier lives
        </h2>
        <div className="grid gap-6 md:grid-cols-3">
          {testimonials.map((item) => (
            <figure
              key={item.attribution}
              className="m-0 flex flex-col rounded-[20px] border-2 border-line bg-surface px-[30px] py-[34px]"
            >
              <blockquote className="m-0 mb-7 text-[1.5em] leading-[1.4]">
                “{item.quote}”
              </blockquote>
              <figcaption className="mt-auto text-[1.02em] font-bold text-accent-dark">
                {item.attribution}
              </figcaption>
            </figure>
          ))}
        </div>
      </section>

      {/* Explore the library */}
      <section className="shell pb-[90px] pt-12">
        <h2 className="mb-6 text-center font-display text-[2.8em] font-extrabold tracking-[-0.01em]">
          Explore our library
        </h2>
        <div className="mb-8 flex flex-wrap justify-center gap-3">
          <Link
            href="/library"
            className="min-h-[48px] rounded-full border-2 border-accent bg-accent px-[22px] py-3 font-semibold text-[1.05em] text-onaccent"
          >
            All videos
          </Link>
          {categories.map((category) => (
            <Link
              key={category.id}
              href={`/library?focus=${encodeURIComponent(category.name)}`}
              className="min-h-[48px] rounded-full border-2 border-line px-[22px] py-3 font-semibold text-[1.05em] hover:bg-accent-soft"
            >
              {category.name}
            </Link>
          ))}
          <Link
            href="/library?focus=Seated"
            className="min-h-[48px] rounded-full border-2 border-line px-[22px] py-3 font-semibold text-[1.05em] hover:bg-accent-soft"
          >
            Seated only
          </Link>
        </div>

        <div className="grid gap-[22px] sm:grid-cols-2 lg:grid-cols-4">
          {categories.map((category) => (
            <Link
              key={category.id}
              href={`/library?focus=${encodeURIComponent(category.name)}`}
              className="flex flex-col overflow-hidden rounded-[18px] border-2 border-line bg-surface transition-transform hover:-translate-y-[3px] hover:border-accent"
            >
              <Poster src={categoryArt(category.name)} className="aspect-video" />
              <div className="p-6">
                <h3 className="m-0 mb-2 text-[1.5em] leading-tight">{category.name}</h3>
                <p className="m-0 text-[1.02em] text-muted">{category.blurb}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>
    </main>
  );
}
