import type { Metadata } from "next";

import { NotificationSettings, ProfileForm } from "@/components/account-forms";
import {
  AccountColumns,
  AccountSection,
  EmailChangedBanner,
  IdentityBanner,
  SecuritySection,
} from "@/components/account/layout";
import { SignOutButton } from "@/components/account/sign-out-button";
import { Card } from "@/components/ui/card";
import { getSecurity } from "@/lib/account";
import { requireStaffPage } from "@/lib/auth";
import { prisma } from "@/lib/db";

export const metadata: Metadata = { title: "Your account" };

const SECTIONS = [
  { id: "profile", label: "Profile" },
  { id: "security", label: "Sign-in & security" },
  { id: "notifications", label: "Notifications" },
];

export default async function StaffAccountPage({ searchParams }: { searchParams: Promise<{ email?: string }> }) {
  const viewer = await requireStaffPage();
  const [{ email }, security, choices] = await Promise.all([
    searchParams,
    getSecurity(viewer),
    prisma.user.findUniqueOrThrow({ where: { id: viewer.id }, select: { notifyInApp: true, notifyEmail: true } }),
  ]);

  return (
    <div className="max-w-[1100px]">
      {email === "changed" ? <EmailChangedBanner /> : null}
      <IdentityBanner viewer={viewer}>
        <span className="rounded-full bg-accent-soft px-3 py-1 font-semibold text-accent-dark">EverGrace staff</span>
      </IdentityBanner>

      <AccountColumns sections={SECTIONS}>
        <AccountSection id="profile" title="Profile" hint="How colleagues see you in the console.">
          <Card>
            <ProfileForm staff name={viewer.name} username={viewer.username} age={null} />
          </Card>
        </AccountSection>
        <SecuritySection security={security}>
          <SignOutButton />
        </SecuritySection>
        <AccountSection id="notifications" title="Notifications" hint="How should we tell you about new videos?">
          <Card>
            <NotificationSettings inApp={choices.notifyInApp} email={choices.notifyEmail} />
          </Card>
        </AccountSection>
      </AccountColumns>
    </div>
  );
}
