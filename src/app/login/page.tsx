import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { LogoMark } from "@/components/logo";
import { SignInForms } from "@/components/sign-in-forms";
import { getViewer } from "@/lib/auth";
import { safePath } from "@/lib/urls";

export const metadata: Metadata = { title: "Log in" };

const ERRORS: Record<string, string> = {
  expired: "That sign-in link has expired or was already used. Enter your email for a new one.",
  moved: "This account moved to a new email address a short time ago. If that was you, use the new one. If it wasn’t, open our email about the change and choose “This wasn’t me”.",
  "missing-token": "That link was incomplete. Please request a new one.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const [viewer, { error, next: rawNext }] = await Promise.all([getViewer(), searchParams]);
  const next = safePath(rawNext) ?? undefined;
  if (viewer) redirect(next ?? (viewer.role === "ADMIN" ? "/admin" : "/dashboard"));

  return (
    <main className="mx-auto max-w-[520px] px-7 pb-[90px] pt-16">
      <div className="rounded-[20px] border-2 border-line bg-surface px-10 py-11 text-center">
        <LogoMark className="mx-auto mb-[22px] block h-[68px] w-[68px]" />
        <h1 className="m-0 mb-3 text-[2.2em]">Welcome back</h1>
        <p className="mx-auto mb-[30px] max-w-[40ch] text-[1.2em] text-muted">
          We’ll email you a magic link to sign in, so there’s no password to remember.
        </p>

        {error && ERRORS[error] ? (
          <p
            className="mb-5 rounded-control border-2 border-[var(--notice-line)] bg-[var(--notice-bg)] px-4 py-3 text-left text-[var(--notice-fg)]"
            role="alert"
          >
            {ERRORS[error]}
          </p>
        ) : null}

        <SignInForms next={next} />

        <p className="mt-6 text-[1.05em] text-muted">
          New here?{" "}
          <Link
            href="/onboarding"
            className="font-bold text-accent-dark underline underline-offset-[3px]"
          >
            Create a free account
          </Link>
        </p>
        <p className="mt-4 border-t border-line pt-4 text-[0.98em] text-muted">
          Staff member?{" "}
          <Link
            href="/admin/login"
            className="font-bold text-accent-dark underline underline-offset-[3px]"
          >
            Admin sign-in
          </Link>
        </p>
      </div>
    </main>
  );
}
