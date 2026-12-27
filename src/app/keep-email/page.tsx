import type { Metadata } from "next";

import { KeepEmailButton } from "@/components/account/confirm-email";
import { ButtonLink } from "@/components/ui/button";
import { findUndo } from "@/lib/account";

// The address holds a token.
export const metadata: Metadata = { title: "Keep your address", referrer: "no-referrer", robots: { index: false } };

/** "This wasn’t me", from the notice sent to the old address. Works signed out. */
export default async function KeepEmailPage({ searchParams }: { searchParams: Promise<{ token?: string; done?: string }> }) {
  const params = await searchParams;
  const token = String(params.token ?? "");
  const change = token ? await findUndo(token) : null;
  const staff = params.done === "staff";

  return (
    <main className="mx-auto max-w-[580px] px-4 pb-20 pt-14 sm:px-7">
      <div className="rounded-[20px] border-2 border-line bg-surface p-6 sm:p-10">
        {params.done ? (
          <>
            <h1 className="m-0 mb-3 text-[1.9em] leading-tight">Your account is safe</h1>
            <p className="mb-6 text-[1.1em] text-muted">
              It uses this address, every device is signed out, and the old password no longer works.{" "}
              {staff ? "Choose a new password to get back in." : "Sign in with an email link to get back in."}
            </p>
            <ButtonLink href={staff ? "/admin/forgot-password" : "/login"} size="lg">
              {staff ? "Choose a new password" : "Sign in"}
            </ButtonLink>
          </>
        ) : change ? (
          <>
            <h1 className="m-0 mb-3 text-[1.9em] leading-tight">Didn’t ask for this?</h1>
            <p className="mb-4 text-[1.1em]">
              {change.confirmedAt ? "Your account was moved" : "Someone asked to move your account"} from{" "}
              <strong className="break-words">{change.oldEmail}</strong> to <strong className="break-words">{change.newEmail}</strong>.
            </p>
            <p className="mb-6 text-muted">
              If that wasn’t you, keep this address. We also sign out every device and remove the password, because someone
              else may have been using your account. If it was you, close this page.
            </p>
            <KeepEmailButton token={token} />
          </>
        ) : (
          <>
            <h1 className="m-0 mb-3 text-[1.9em] leading-tight">This link no longer works</h1>
            <p className="mb-6 text-[1.1em] text-muted">
              It has expired, or the change was already stopped. If you are worried about your account, sign in and look
              under “Sign-in &amp; security”.
            </p>
            <ButtonLink href="/login">Sign in</ButtonLink>
          </>
        )}
      </div>
    </main>
  );
}
