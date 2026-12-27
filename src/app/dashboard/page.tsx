import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { FocusDonut } from "@/components/charts/focus-donut";
import { PracticeMinutesChart } from "@/components/charts/practice-minutes-chart";
import { FollowChips } from "@/components/follow-chips";
import { CheckIcon, ClockIcon, FlameIcon, PlayIcon, VideoIcon } from "@/components/icons";
import { ManagePlanButton } from "@/components/manage-plan-button";
import { MoodSlider } from "@/components/mood-slider";
import { MyLibraryTabs } from "@/components/my-library-tabs";
import { ReadAloudHeading } from "@/components/preferences-provider";
import { PlanBadge } from "@/components/ui/badge";
import { Card, SectionHeading, StatCard } from "@/components/ui/card";
import { buttonClass, TextLink } from "@/components/ui/button";
import { Poster } from "@/components/ui/poster";
import { VideoCard } from "@/components/video-card";
import { getViewer } from "@/lib/auth";
import { PLAN_UNLOCKS, TRACK_LABEL } from "@/lib/domain";
import { change, localHour } from "@/lib/practice";
import { getDashboardData } from "@/lib/queries";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Your dashboard" };

export default async function DashboardPage() {
  const viewer = await getViewer();
  if (!viewer) redirect("/login?next=/dashboard");

  const data = await getDashboardData(viewer);
  const firstName = viewer.name?.split(" ")[0] ?? "there";

  const [lastWeek, thisWeek] = data.weeklyMinutes.slice(-2).map((week) => week.minutes);
  const { suggested } = data;
  const started = suggested !== null && suggested.percent > 0 && suggested.percent < 90;

  const sections = [
    { href: "#today", label: "Today" },
    { href: "#progress", label: "Your progress" },
    ...(data.newForYou.length > 0 ? [{ href: "#new", label: "New for you" }] : []),
    { href: "#my-library", label: "My Library" },
    { href: "#following", label: "Following" },
  ];

  return (
    <main className="mx-auto max-w-[1240px] px-4 pb-16 pt-7 sm:px-7">
      <ReadAloudHeading text="Your dashboard" />

      <div className="mb-6 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div>
          <h1 className="m-0 text-[2.1em] leading-tight">{greeting(viewer.timezone)}, {firstName}.</h1>
          <p className="m-0 mt-1 text-[1.1em] text-muted">
            Here’s how your practice is going. Take it slow and enjoy it.
          </p>
        </div>
        <nav aria-label="On this page" className="-mx-2 flex flex-wrap">
          {sections.map(({ href, label }) => (
            <a
              key={href}
              href={href}
              className="inline-flex min-h-touch items-center rounded-control px-3 py-2 font-semibold text-accent-dark transition-colors hover:bg-accent-soft"
            >
              {label}
            </a>
          ))}
        </nav>
      </div>

      {!viewer.track ? (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-card border-2 border-[var(--notice-line)] bg-[var(--notice-bg)] px-5 py-4">
          <p className="m-0 text-[var(--notice-fg)]">
            You haven’t done the health check-in yet — it’s what matches sessions to your body.
          </p>
          <Link href="/onboarding" className={buttonClass("primary", "md")}>
            Take the check-in
          </Link>
        </div>
      ) : null}

      <section id="today" aria-label="Today" className="mb-6 grid gap-6 xl:grid-cols-[1.9fr_1fr]">
        {suggested ? (
          <div className="grid overflow-hidden rounded-[20px] border-2 border-line bg-surface md:grid-cols-[1.1fr_1fr]">
            <Poster src={suggested.thumbnailUrl} className="min-h-[220px] [&>img]:object-[68%_50%]" />
            <div className="flex flex-col p-5 sm:p-7">
              <p className="m-0 mb-2 font-semibold text-accent-dark">
                {started ? "Pick up where you left off" : "Today’s suggested session"}
              </p>
              <h2 className="m-0 mb-2 text-[1.6em] leading-tight">{suggested.title}</h2>
              <p className="m-0 text-muted">{suggested.metaLine}</p>
              {started ? (
                <div className="mt-4">
                  <div aria-hidden className="h-2 overflow-hidden rounded-full bg-line">
                    <div className="h-full rounded-full bg-accent" style={{ width: `${suggested.percent}%` }} />
                  </div>
                  <p className="m-0 mt-1.5 text-[0.95em] text-muted">{suggested.percent}% watched</p>
                </div>
              ) : null}
              <Link href={`/library/${suggested.slug}`} className={buttonClass("primary", "lg", "mt-5 self-start")}>
                <PlayIcon size={22} />
                {started ? "Continue watching" : "Start this session"}
              </Link>
              <p className="m-0 mt-auto pt-4 text-[0.95em] text-muted">
                {viewer.track ? `Matched to your ${TRACK_LABEL[viewer.track]} track. ` : ""}
                <TextLink href="/library">Choose another</TextLink>
              </p>
            </div>
          </div>
        ) : (
          <Card>
            <h2 className="m-0 mb-2 text-[1.5em]">No sessions yet</h2>
            <p className="m-0 text-muted">The catalog is empty. Once staff publish a video it appears here.</p>
          </Card>
        )}

        <Card className="flex flex-col">
          <h2 className="m-0 mb-1.5 text-[1.35em]">How is your body feeling today?</h2>
          <p className="m-0 mb-[22px] text-muted">Check in before you begin.</p>
          <MoodSlider initial={data.mood} />
        </Card>
      </section>

      <section id="progress" aria-label="Your progress" className="mb-10 grid gap-6">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Current streak" value={data.stats.streak} unit={data.stats.streak === 1 ? "day" : "days"} icon={<FlameIcon />} />
          <StatCard label="Minutes this month" value={data.stats.minutesThisMonth} unit="min" icon={<ClockIcon />} />
          <StatCard label="Sessions done" value={data.stats.sessions} unit="total" icon={<VideoIcon />} />
          <StatCard label="Lessons complete" value={data.stats.lessonsComplete} unit={data.stats.lessonsComplete === 1 ? "lesson" : "lessons"} icon={<CheckIcon size={20} />} />
        </div>

        <Card>
          <SectionHeading
            title="Your last seven days"
            description={`${thisWeek} minutes, ${change(thisWeek, lastWeek).toLowerCase()}.`}
          />
          <WeekStrip days={data.lastSevenDays} />
        </Card>

        <div className="grid gap-6 xl:grid-cols-[1.55fr_1fr]">
          <Card>
            <SectionHeading title="Practice minutes" description="Weekly minutes over the last 8 weeks." />
            <PracticeMinutesChart data={data.weeklyMinutes} />
          </Card>
          <Card>
            <SectionHeading title="Practice by focus" description="Where your time has gone." />
            <FocusDonut data={data.focusBreakdown} />
          </Card>
        </div>
      </section>

      {data.newForYou.length > 0 ? (
        <section id="new" className="mb-10">
          <SectionHeading
            title="New for you"
            description="Fresh videos matched to the skills, masters, and levels you follow."
          >
            <TextLink href="/library?sort=newest">See the newest videos</TextLink>
          </SectionHeading>
          <div className="grid gap-[22px] sm:grid-cols-2 xl:grid-cols-3">
            {data.newForYou.slice(0, 3).map((video) => (
              <VideoCard
                key={video.id}
                video={video}
                variant="compact"
                reason={video.reason}
              />
            ))}
          </div>
        </section>
      ) : null}

      <section id="my-library" className="mb-10">
        <SectionHeading
          title="My Library"
          description="Your subscribed courses and saved videos, all in one place."
        >
          <TextLink href="/library">Browse all videos</TextLink>
        </SectionHeading>
        <MyLibraryTabs library={data.library} />
      </section>

      <section id="following" className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <Card>
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 className="m-0 mb-1 text-[1.35em]">Your subscriptions</h2>
            <span className="font-semibold text-muted">{data.follows.count} active</span>
          </div>
          <p className="m-0 mb-[18px] text-muted">
            Follow what you like — we’ll notify you when new videos are added.
          </p>
          <FollowChips follows={data.follows} plan={viewer.plan} />
        </Card>

        <Card className="flex flex-col">
          <h2 className="m-0 mb-1.5 text-[1.35em]">Your access level</h2>
          <p className="m-0 mb-4 text-muted">Controls which videos you can watch.</p>
          <PlanBadge plan={viewer.plan} className="self-start text-[0.95em]" />
          <p className="mb-5 mt-3.5 text-muted">{PLAN_UNLOCKS[viewer.plan]}</p>

          {viewer.plan === "PREMIUM" ? (
            <p className="m-0 mb-4 mt-auto rounded-control bg-success-soft px-4 py-3.5 font-bold text-success">
              ✓ You have full access to every video.
            </p>
          ) : null}

          <ManagePlanButton className="mt-auto w-full" />
        </Card>
      </section>
    </main>
  );
}

/** One column a day. A practised day has a tick and its minutes, not just a color. */
function WeekStrip({ days }: { days: { day: string; minutes: number }[] }) {
  const name = (day: string, weekday: "short" | "long") =>
    new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { weekday, timeZone: "UTC" });
  return (
    <ol role="list" className="m-0 grid list-none grid-cols-7 gap-1 p-0 text-center sm:gap-3">
      {days.map(({ day, minutes }, index) => {
        const practised = minutes > 0;
        const today = index === days.length - 1;
        return (
          <li key={day} className={cn("rounded-control py-3", today && "bg-accent-soft")}>
            <span className="sr-only">
              {today ? "Today" : name(day, "long")}: {practised ? `${minutes} minutes` : "no practice"}
            </span>
            <span aria-hidden className="block text-[14px] font-semibold text-muted">{name(day, "short")}</span>
            <span
              aria-hidden
              className={cn(
                "mx-auto my-2 flex h-8 w-8 items-center justify-center rounded-full border-2 sm:h-10 sm:w-10",
                practised ? "border-success bg-success-soft text-success" : "border-line text-transparent",
              )}
            >
              <CheckIcon size={18} />
            </span>
            <span aria-hidden className="block text-[14px] text-muted">{practised ? `${minutes}m` : "–"}</span>
          </li>
        );
      })}
    </ol>
  );
}

function greeting(timezone: string): string {
  const hour = localHour(new Date(), timezone);
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}
