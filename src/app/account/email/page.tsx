import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { ConfirmEmailPage } from "@/components/account/confirm-email-page";
import { getViewer } from "@/lib/auth";
import { withQuery } from "@/lib/urls";

// The address holds a one-time token.
export const metadata: Metadata = { title: "Confirm your address", referrer: "no-referrer", robots: { index: false } };

export default async function MemberEmailPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const [viewer, { token }] = await Promise.all([getViewer(), searchParams]);
  const value = String(token ?? "");
  if (!viewer) redirect(withQuery("/login", { next: withQuery("/account/email", { token: value }) }));

  return (
    <main className="px-4 pb-20 pt-12 sm:px-7">
      <h1 className="sr-only">Your email address</h1>
      <ConfirmEmailPage viewer={viewer} token={value} />
    </main>
  );
}
