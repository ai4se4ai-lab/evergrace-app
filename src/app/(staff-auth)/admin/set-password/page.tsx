import type { Metadata } from "next";
import Link from "next/link";

import { SetPasswordForm } from "@/components/admin/password-forms";
import { findStaffToken } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Choose a password",
  // The address holds a one-time token.
  referrer: "no-referrer",
  robots: { index: false },
};

export default async function SetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token = "" } = await searchParams;
  const found = await findStaffToken(token);

  return (
    <main className="mx-auto max-w-[520px] px-7 pb-[90px] pt-16">
      <div className="rounded-[20px] border-2 border-line bg-surface px-10 py-11">
        {found ? (
          <>
            <h1 className="m-0 mb-2 text-[2em]">Choose a password</h1>
            <p className="mb-6 text-muted">For {found.email}.</p>
            <SetPasswordForm token={token} />
          </>
        ) : (
          <>
            <h1 className="m-0 mb-2 text-[2em]">That link has expired</h1>
            <p className="mb-5 text-muted">Links work once, for a limited time.</p>
            <Link href="/admin/forgot-password" className="font-bold text-accent-dark underline">
              Ask for a new one
            </Link>
          </>
        )}
      </div>
    </main>
  );
}
