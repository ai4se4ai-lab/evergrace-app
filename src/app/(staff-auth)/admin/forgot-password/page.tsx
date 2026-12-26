import type { Metadata } from "next";
import Link from "next/link";

import { ForgotPasswordForm } from "@/components/admin/password-forms";

export const metadata: Metadata = { title: "Reset your password" };

export default function ForgotPasswordPage() {
  return (
    <main className="mx-auto max-w-[520px] px-7 pb-[90px] pt-16">
      <div className="rounded-[20px] border-2 border-line bg-surface px-10 py-11">
        <h1 className="m-0 mb-2 text-[2em]">Reset your password</h1>
        <p className="mb-6 text-muted">For staff. Members sign in with an emailed link instead.</p>
        <ForgotPasswordForm />
        <p className="mt-5">
          <Link href="/admin/login" className="font-bold text-accent-dark underline">
            Back to staff sign-in
          </Link>
        </p>
      </div>
    </main>
  );
}
