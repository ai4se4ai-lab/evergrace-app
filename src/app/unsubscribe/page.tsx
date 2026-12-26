import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { Button } from "@/components/ui/button";
import { prisma } from "@/lib/db";
import { verifyUnsubscribe } from "@/lib/notifications/unsubscribe";

export const metadata: Metadata = { title: "Stop emails", robots: { index: false } };

/**
 * Opened from an email, so it works without signing in. The change needs a
 * button press because mail scanners open every link they see.
 */
export default async function UnsubscribePage({
  searchParams,
}: {
  searchParams: Promise<{ u?: string; t?: string; done?: string }>;
}) {
  const { u = "", t = "", done } = await searchParams;
  const valid = Boolean(u && t) && verifyUnsubscribe(u, t);

  async function stopEmails() {
    "use server";
    if (!verifyUnsubscribe(u, t)) return;
    await prisma.user.updateMany({ where: { id: u }, data: { notifyEmail: false } });
    redirect("/unsubscribe?done=1");
  }

  return (
    <main className="mx-auto max-w-[560px] px-7 pb-20 pt-16">
      <div className="rounded-[20px] border-2 border-line bg-surface p-10">
        {done ? (
          <>
            <h1 className="m-0 mb-3 text-[2em]">Emails are off</h1>
            <p className="m-0 text-[1.1em] text-muted">
              We won’t email you about new videos any more. You can turn this back on in{" "}
              <Link href="/account#notifications" className="font-bold text-accent-dark underline">
                your account
              </Link>
              .
            </p>
          </>
        ) : valid ? (
          <form action={stopEmails}>
            <h1 className="m-0 mb-3 text-[2em]">Stop emails about new videos?</h1>
            <p className="mb-7 text-[1.1em] text-muted">
              You’ll still get sign-in links, and notifications inside EverGrace.
            </p>
            <Button type="submit" size="lg">
              Stop these emails
            </Button>
          </form>
        ) : (
          <>
            <h1 className="m-0 mb-3 text-[2em]">That link didn’t work</h1>
            <p className="m-0 text-[1.1em] text-muted">
              Sign in and choose your emails in{" "}
              <Link href="/account#notifications" className="font-bold text-accent-dark underline">
                your account
              </Link>
              .
            </p>
          </>
        )}
      </div>
    </main>
  );
}
