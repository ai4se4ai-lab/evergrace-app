import type { Metadata } from "next";

import { ConfirmEmailPage } from "@/components/account/confirm-email-page";
import { requireStaffPage } from "@/lib/auth";

// The address holds a one-time token.
export const metadata: Metadata = { title: "Confirm your address", referrer: "no-referrer", robots: { index: false } };

export default async function StaffEmailPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const viewer = await requireStaffPage();
  return <ConfirmEmailPage viewer={viewer} token={String((await searchParams).token ?? "")} />;
}
