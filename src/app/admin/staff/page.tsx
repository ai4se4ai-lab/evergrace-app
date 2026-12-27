import type { Metadata } from "next";

import { StaffManager } from "@/components/admin/staff-manager";
import { Card } from "@/components/ui/card";
import { requireStaffPage } from "@/lib/auth";
import { prisma } from "@/lib/db";

export const metadata: Metadata = { title: "Staff" };

export default async function StaffPage() {
  const viewer = await requireStaffPage();
  const [staff, invites] = await Promise.all([
    prisma.user.findMany({
      where: { role: "ADMIN" },
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true, email: true, username: true, avatar: true },
    }),
    prisma.staffToken.findMany({
      where: { purpose: "INVITE", usedAt: null, expires: { gt: new Date() } },
      orderBy: { expires: "asc" },
    }),
  ]);

  return (
    <Card>
      <h2 className="m-0 mb-1 text-[1.4em]">Staff</h2>
      <p className="m-0 mb-6 max-w-prose text-muted">
        Everyone here can manage videos and see member health answers. Invite only people who need
        that.
      </p>
      <StaffManager
        selfId={viewer.id}
        staff={staff}
        invites={invites.map(({ id, email, expires }) => ({
          id,
          email,
          expires: expires.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }),
        }))}
      />
    </Card>
  );
}
