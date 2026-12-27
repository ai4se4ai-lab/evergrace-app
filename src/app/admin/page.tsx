import type { Metadata } from "next";
import Link from "next/link";

import { ComingUp } from "@/components/admin/calendar/coming-up";
import { PracticeMinutesChart } from "@/components/charts/practice-minutes-chart";
import {
  AlertIcon, CardIcon, CheckIcon, ChevronRightIcon, ClockIcon, CalendarIcon, MegaphoneIcon, PeopleIcon, PulseIcon,
  DocumentIcon, UploadIcon,
} from "@/components/icons";
import { Avatar } from "@/components/ui/avatar";
import { PlanBadge } from "@/components/ui/badge";
import { TextLink } from "@/components/ui/button";
import { Card, SectionHeading, StatCard } from "@/components/ui/card";
import { Meter } from "@/components/ui/meter";
import { requireStaffPage } from "@/lib/auth";
import { MEMBER_STATUSES, MEMBER_STATUS_LABEL, PLANS, PLAN_LABEL, relativeTime } from "@/lib/domain";
import { getAdminOverview } from "@/lib/overview";
import { change, localDay, shiftDay } from "@/lib/practice";
import { getComingUp } from "@/lib/schedule";

export const metadata: Metadata = { title: "Admin overview" };

const ACTIONS = [
  { href: "/admin/videos/upload", label: "Upload a video", Icon: UploadIcon },
  { href: "/admin/calendar?new=1", label: "Schedule a class", Icon: CalendarIcon },
  { href: "/admin/content/blog/new", label: "Write a post", Icon: DocumentIcon },
  { href: "/admin/announcements", label: "Send an announcement", Icon: MegaphoneIcon },
];

export default async function AdminOverviewPage() {
  const viewer = await requireStaffPage();
  const today = localDay(new Date(), viewer.timezone);
  const [overview, comingUp] = await Promise.all([getAdminOverview(), getComingUp(shiftDay(today, -1), 40)]);
  const { members, weekly, topVideos, videos, undelivered, pastDue, activity } = overview;

  const share = (count: number) => (members.total > 0 ? Math.round((count / members.total) * 100) : 0);
  const [lastWeek, thisWeek] = weekly.slice(-2).map((week) => week.minutes);
  const paid = members.byPlan.MEMBER + members.byPlan.PREMIUM;
  const longest = Math.max(1, ...topVideos.map((video) => video.minutes));

  const attention = [
    { count: videos.FAILED, one: "video failed to process", many: "videos failed to process", href: "/admin/videos?status=FAILED" },
    { count: undelivered, one: "message couldn’t be delivered", many: "messages couldn’t be delivered", href: "/admin/activity" },
    { count: videos.DRAFT, one: "video is still a draft", many: "videos are still drafts", href: "/admin/videos?status=DRAFT" },
    { count: members.byStatus.AT_RISK, one: "member may be drifting away", many: "members may be drifting away", href: "/admin/users?status=AT_RISK" },
  ].filter((item) => item.count);

  return (
    <div className="grid gap-6">
      <ul role="list" className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2 xl:grid-cols-4">
        {ACTIONS.map(({ href, label, Icon }) => (
          <li key={href}>
            <Link
              href={href}
              className="flex h-full min-h-[60px] items-center gap-3 rounded-card border-2 border-line bg-surface px-4 py-3 font-bold text-fg transition-colors hover:border-accent hover:bg-accent-soft"
            >
              <Icon size={22} className="flex-none text-accent-dark" />
              {label}
            </Link>
          </li>
        ))}
      </ul>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Members"
          value={members.total.toLocaleString("en-US")}
          hint={`${members.joined30} joined in the last 30 days`}
          icon={<PeopleIcon />}
          href="/admin/users"
        />
        <StatCard
          label="Active this week"
          value={members.active7.toLocaleString("en-US")}
          hint={`${share(members.active7)}% of all members`}
          icon={<PulseIcon />}
          href="/admin/reports"
        />
        <StatCard
          label="Practice this week"
          value={thisWeek.toLocaleString("en-US")}
          unit="min"
          hint={change(thisWeek, lastWeek)}
          icon={<ClockIcon />}
          href="/admin/reports"
        />
        <StatCard
          label="On a paid plan"
          value={paid.toLocaleString("en-US")}
          hint={`${share(paid)}% of all members`}
          icon={<CardIcon />}
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <Card className="flex flex-col">
          <SectionHeading title="Practice minutes" description="Everyone together, over the last 8 weeks.">
            <TextLink href="/admin/reports">Full report</TextLink>
          </SectionHeading>
          <PracticeMinutesChart data={weekly} />
        </Card>

        <div className="grid content-start gap-6">
        <Card>
          <SectionHeading title="Needs attention" />
          {attention.length + pastDue.length === 0 ? (
            <p className="m-0 flex items-center gap-3 rounded-control bg-success-soft px-4 py-3.5 font-semibold text-success">
              <CheckIcon className="flex-none" /> Nothing needs you right now.
            </p>
          ) : (
            <ul role="list" className="-mx-2 m-0 flex list-none flex-col gap-1 p-0">
              {attention.map(({ count, one, many, href }) => (
                <AttentionRow key={href} href={href}>
                  <strong>{count}</strong> {count === 1 ? one : many}
                </AttentionRow>
              ))}
              {pastDue.map((member) => (
                <AttentionRow key={member.id} href={`/admin/users/${member.id}`}>
                  <strong>{member.name}</strong> has a payment that didn’t go through
                </AttentionRow>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <SectionHeading title="Coming up">
            <TextLink href="/admin/calendar">Calendar</TextLink>
          </SectionHeading>
          <ComingUp items={comingUp} serverDay={today} />
        </Card>
        </div>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-2 xl:grid-cols-3">
        <Card>
          <SectionHeading title="Members at a glance" />
          <h3 className="m-0 mb-2 text-[1em] text-muted">By activity</h3>
          <div className="mb-6 grid gap-1">
            {MEMBER_STATUSES.map((status) => (
              <Meter
                key={status}
                href={`/admin/users?status=${status}`}
                label={MEMBER_STATUS_LABEL[status]}
                value={String(members.byStatus[status])}
                percent={share(members.byStatus[status])}
              />
            ))}
          </div>
          <h3 className="m-0 mb-2 text-[1em] text-muted">By plan</h3>
          <div className="grid gap-1">
            {PLANS.map((plan) => (
              <Meter
                key={plan}
                href={`/admin/users?plan=${plan}`}
                label={PLAN_LABEL[plan]}
                value={String(members.byPlan[plan])}
                percent={share(members.byPlan[plan])}
              />
            ))}
          </div>
        </Card>

        <Card>
          <SectionHeading title="Most practised" description="Minutes in the last 30 days." />
          {topVideos.length === 0 ? (
            <p className="m-0 text-muted">No practice in the last 30 days.</p>
          ) : (
            <div className="grid gap-1">
              {topVideos.map((video) => (
                <Meter
                  key={video.id}
                  href={`/admin/videos/${video.id}`}
                  label={video.title}
                  value={`${video.minutes} min`}
                  percent={(video.minutes / longest) * 100}
                />
              ))}
            </div>
          )}
        </Card>

        <Card className="lg:col-span-2 xl:col-span-1">
          <SectionHeading title="Newest members">
            <TextLink href="/admin/users">All members</TextLink>
          </SectionHeading>
          {members.newest.length === 0 ? <p className="m-0 text-muted">Nobody has joined yet.</p> : null}
          <ul role="list" className="-mx-2 m-0 flex list-none flex-col gap-1 p-0">
            {members.newest.map((member) => (
              <li key={member.id}>
                <Link
                  href={`/admin/users/${member.id}`}
                  className="flex min-h-touch items-center gap-3 rounded-control px-2 py-2 text-fg transition-colors hover:bg-accent-soft"
                >
                  <Avatar name={member.name} src={member.avatar} />
                  <span className="min-w-0 flex-1">
                    <strong className="block">{member.name}</strong>
                    <span className="block text-[0.92em] text-muted">Joined {relativeTime(member.joined).toLowerCase()}</span>
                  </span>
                  <PlanBadge plan={member.plan} />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card>
        <SectionHeading title="Recent staff activity">
          <TextLink href="/admin/activity">See all activity</TextLink>
        </SectionHeading>
        {activity.length === 0 ? (
          <p className="m-0 text-muted">Changes made by staff will be listed here.</p>
        ) : (
          <ul role="list" className="m-0 grid list-none gap-x-8 p-0 lg:grid-cols-2">
            {activity.map((row) => (
              <li key={row.id} className="border-b border-line py-3">
                <strong>{row.action}</strong> <span className="break-words">{row.target}</span>
                <span className="block text-[0.92em] text-muted">
                  {row.actorEmail} · {relativeTime(row.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function AttentionRow({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <li>
      <Link
        href={href}
        className="flex min-h-touch items-center gap-3 rounded-control px-2 py-2.5 text-fg transition-colors hover:bg-accent-soft"
      >
        <AlertIcon className="flex-none text-warn" />
        <span className="min-w-0 flex-1">{children}</span>
        <ChevronRightIcon size={16} className="flex-none text-muted" />
      </Link>
    </li>
  );
}
