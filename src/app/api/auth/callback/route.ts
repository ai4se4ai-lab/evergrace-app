import { NextResponse, type NextRequest } from "next/server";

import { consumeMagicLink } from "@/lib/auth";
import { getVideoReturnPath, withVideoReturnPath } from "@/lib/search-params";

/** Consume the magic link and carry any video destination through sign-in. */
export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token");
  const next = getVideoReturnPath(request.nextUrl.searchParams.get("next"));

  if (!token) {
    return redirectToLogin("missing-token", next);
  }

  const viewer = await consumeMagicLink(token);
  if (!viewer) {
    return redirectToLogin("expired", next);
  }

  const destination = viewer.track ? (next ?? "/dashboard") : withVideoReturnPath("/onboarding", next);
  return redirectOnCurrentOrigin(destination);
}

function redirectToLogin(error: string, next: string | undefined) {
  const params = new URLSearchParams({ error });
  if (next) params.set("next", next);
  return redirectOnCurrentOrigin(`/login?${params}`);
}

function redirectOnCurrentOrigin(location: string) {
  return new NextResponse(null, { status: 307, headers: { location } });
}
