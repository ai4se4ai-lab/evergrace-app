import { NextResponse, type NextRequest } from "next/server";

import { markNotificationsRead } from "@/actions/member";
import { getViewer } from "@/lib/auth";
import { getNotifications } from "@/lib/queries";

/** The header bell: the newest notifications and the unread total. */
export async function GET() {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ items: [], unread: 0, total: 0 });
  return NextResponse.json(await getNotifications(viewer), {
    headers: { "Cache-Control": "no-store" },
  });
}

/** Marks one read when given `{ id }`, otherwise all of them. */
export async function PATCH(request: NextRequest) {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await request.json().catch(() => ({}))) as { id?: unknown };
  await markNotificationsRead(typeof body.id === "string" ? body.id : undefined);
  return NextResponse.json(await getNotifications(viewer));
}
