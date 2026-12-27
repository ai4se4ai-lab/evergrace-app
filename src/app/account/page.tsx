import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import {
  AccountColumns,
  AccountSection,
  EmailChangedBanner,
  IdentityBanner,
  SecuritySection,
} from "@/components/account/layout";
import { SignOutButton } from "@/components/account/sign-out-button";
import {
  DeleteAccountForm,
  KeepPlanButton,
  NotificationSettings,
  ProfileForm,
} from "@/components/account-forms";
import { ManagePlanButton } from "@/components/manage-plan-button";
import { ReadAloudHeading } from "@/components/preferences-provider";
import { buttonClass } from "@/components/ui/button";
import { PlanBadge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { getSecurity } from "@/lib/account";
import { getViewer } from "@/lib/auth";
import { createBillingProvider, upgradesAvailable } from "@/lib/billing";
import { formatCents } from "@/lib/billing/rules";
import { prisma } from "@/lib/db";
import { PLAN_LABEL, PLAN_PERKS, type Plan, PLAN_UNLOCKS, TRACK_DESCRIPTION, TRACK_LABEL } from "@/lib/domain";

export const metadata: Metadata = { title: "Your account" };

const SECTIONS = [
  { id: "profile", label: "Profile" },
  { id: "security", label: "Sign-in & security" },
  { id: "plan", label: "Plan & track" },
  { id: "notifications", label: "Notifications" },
  { id: "information", label: "Your information" },
];

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ upgraded?: string; cancelled?: string; changed?: string; email?: string }>;
}) {
  const viewer = await getViewer();
  if (!viewer) redirect("/login?next=/account");
  if (viewer.role === "ADMIN") redirect("/admin/account");

  const [{ upgraded, cancelled, changed, email: emailChange }, user, security] = await Promise.all([
    searchParams,
    prisma.user.findUniqueOrThrow({
      where: { id: viewer.id },
      include: {
        healthAnswers: true,
        subscription: true,
        invoices: { orderBy: { createdAt: "desc" }, take: 24 },
      },
    }),
    getSecurity(viewer),
  ]);
  const { healthAnswers: checkIn, subscription, invoices } = user;
  const pendingPlan = subscription?.pendingPlan as Plan | null | undefined;
  const periodEnd = subscription?.currentPeriodEnd;

  return (
    <main className="mx-auto max-w-[1100px] px-4 pb-20 pt-9 sm:px-7">
      <ReadAloudHeading text="Your account" />

      <h1 className="m-0 mb-1 text-[2.2em] leading-tight">Your account</h1>
      <p className="mb-6 text-[1.15em] text-muted">
        Your details, how you sign in, your plan, and what we send you.
      </p>

      {emailChange === "changed" ? <EmailChangedBanner /> : null}
      {upgraded ? (
        <p role="status" className="mb-6 rounded-card border-2 border-success bg-success-soft px-5 py-4 font-semibold text-success">
          {viewer.plan === "BASIC"
            ? "✓ Payment received. Your new plan opens as soon as it is confirmed, usually within a minute."
            : `✓ You’re on the ${PLAN_LABEL[viewer.plan]} plan. Your new videos are open.`}
        </p>
      ) : null}
      {changed ? (
        <p role="status" className="mb-6 rounded-card border-2 border-line bg-surface px-5 py-4 font-semibold">
          Your change is saved.
        </p>
      ) : null}
      {cancelled ? (
        <p className="mb-6 rounded-card border-2 border-line bg-surface px-5 py-4 text-muted">
          No changes were made — you’re still on the {PLAN_LABEL[viewer.plan]} plan.
        </p>
      ) : null}

      <IdentityBanner viewer={viewer}>
        <PlanBadge plan={viewer.plan} />
      </IdentityBanner>

      <AccountColumns sections={SECTIONS}>
        <AccountSection id="profile" title="Profile" hint="What we call you.">
          <Card>
            <ProfileForm name={user.name} username={user.username} age={user.age} />
          </Card>
        </AccountSection>

        <SecuritySection security={security}>
          <SignOutButton />
        </SecuritySection>

        <AccountSection id="plan" title="Plan & track" hint="What you can watch, and what we suggest." columns>
          <Card className="flex flex-col">
            <h3 className="m-0 mb-1.5 text-[1.2em]">Your plan</h3>
            <PlanBadge plan={viewer.plan} className="mt-2 self-start text-[0.95em]" />
            <p className="mt-3.5 text-[1.02em] text-muted">{PLAN_UNLOCKS[viewer.plan]}</p>
            <ul role="list" className="mb-6 mt-2 flex list-none flex-col gap-2 p-0">
              {PLAN_PERKS[viewer.plan].map((perk) => (
                <li key={perk} className="flex gap-2">
                  <span className="text-success" aria-hidden>
                    ✓
                  </span>
                  {perk}
                </li>
              ))}
            </ul>
            {subscription?.status === "PAST_DUE" ? (
              <p className="mb-4 rounded-control border-2 border-[var(--notice-line)] bg-[var(--notice-bg)] px-4 py-3 font-semibold text-[var(--notice-fg)]">
                Your last payment didn’t go through. Please update your card to keep your plan.
              </p>
            ) : null}
            {pendingPlan && periodEnd ? (
              <div className="mb-4 rounded-control border-2 border-[var(--notice-line)] bg-[var(--notice-bg)] px-4 py-3">
                <p className="m-0 mb-3 text-[var(--notice-fg)]">
                  You move to {PLAN_LABEL[pendingPlan]} on {longDate(periodEnd)}. Until then nothing
                  changes.
                </p>
                {subscription.provider === "local" ? (
                  <KeepPlanButton label={`Stay on the ${PLAN_LABEL[viewer.plan]} plan`} />
                ) : null}
              </div>
            ) : subscription?.provider === "comp" && subscription.status === "ACTIVE" ? (
              <p className="mb-4 text-muted">Given to you by EverGrace staff, at no charge.</p>
            ) : periodEnd ? (
              <p className="mb-4 text-muted">Renews on {longDate(periodEnd)}.</p>
            ) : null}
            <ManagePlanButton className="mt-auto w-full" />
            <p className="m-0 mt-3 text-[0.92em] text-muted">
              {createBillingProvider().name === "stripe"
                ? "Payments and cancellation are handled by Stripe."
                : upgradesAvailable()
                  ? "Test billing: this site isn’t connected to a payment provider, so no money is taken."
                  : "Online payments aren’t set up yet, so plans can’t be upgraded here."}
            </p>
          </Card>
          <Card className="flex flex-col">
            <h3 className="m-0 mb-1.5 text-[1.2em]">Your track</h3>
            {viewer.track ? (
              <>
                <span className="mt-2 self-start rounded-full bg-accent-soft px-4 py-2 font-semibold text-accent-dark">
                  {TRACK_LABEL[viewer.track]}
                </span>
                <p className="mt-3.5 text-[1.02em] text-muted">
                  {TRACK_DESCRIPTION[viewer.track]}
                </p>
                {checkIn ? (
                  <p className="m-0 mt-auto text-[0.95em] text-muted">
                    Last answered{" "}
                    {longDate(checkIn.answeredAt)}.
                    {viewer.intensityClearedAt
                      ? ` You unlocked moderate sessions on ${longDate(viewer.intensityClearedAt)}.`
                      : ""}
                  </p>
                ) : null}
                <Link
                  href="/onboarding"
                  className="mt-4 font-bold text-accent-dark underline underline-offset-[3px]"
                >
                  Retake the health check-in
                </Link>
              </>
            ) : (
              <>
                <p className="mt-2 text-muted">
                  You haven’t taken the health check-in yet. It’s four questions and it decides which
                  movements we suggest.
                </p>
                <Link
                  href="/onboarding"
                  className="mt-auto font-bold text-accent-dark underline underline-offset-[3px]"
                >
                  Take the check-in
                </Link>
              </>
            )}
          </Card>
          {invoices.length > 0 ? (
            <Card className="md:col-span-2">
              <h3 className="m-0 mb-4 text-[1.2em]">Payments</h3>
              <div role="region" aria-label="Payments" tabIndex={0} className="relative overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b-2 border-line text-muted">
                      <th scope="col" className="py-2 pr-4">Date</th>
                      <th scope="col" className="py-2 pr-4">What for</th>
                      <th scope="col" className="py-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoices.map((invoice) => (
                      <tr key={invoice.id} className="border-b border-line">
                        <td className="py-3 pr-4 whitespace-nowrap">{longDate(invoice.createdAt)}</td>
                        <td className="py-3 pr-4">
                          {invoice.description}
                          {invoice.provider === "local" ? (
                            <span className="text-muted"> (test, not charged)</span>
                          ) : null}
                        </td>
                        <td className="py-3 text-right font-semibold">
                          {formatCents(invoice.amountCents)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          ) : null}
        </AccountSection>

        <AccountSection id="notifications" title="Notifications" hint="How should we tell you about new videos?">
          <Card>
            <NotificationSettings inApp={user.notifyInApp} email={user.notifyEmail} />
          </Card>
        </AccountSection>

        <AccountSection id="information" title="Your information" hint="Download everything we hold about you, or close your account.">
          <Card>
            <a href="/api/account/export" download className={buttonClass("outline")}>
              Download my information
            </a>
            <div className="mt-5 border-t border-line pt-3">
              <DeleteAccountForm email={viewer.email} />
            </div>
          </Card>
        </AccountSection>
      </AccountColumns>
    </main>
  );
}

function longDate(date: Date): string {
  return date.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
}
