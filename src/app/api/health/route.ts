import { NextResponse } from "next/server";

import { checkDatabaseHealth } from "@/lib/health";

export const dynamic = "force-dynamic";

/** Readiness probe for Docker and CI. Public, so details go to the log only. */
export async function GET() {
  const health = await checkDatabaseHealth();
  if (!health.ok) console.error("[health] database unreachable:", health.error);
  return NextResponse.json({ ok: health.ok }, { status: health.ok ? 200 : 503 });
}
