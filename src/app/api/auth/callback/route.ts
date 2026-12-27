import { NextResponse, type NextRequest } from "next/server";

import { AddressMoved, consumeMagicLink } from "@/lib/auth";
import { env } from "@/lib/env";

/** Where a sign-in link lands. Spends the token, then sends the member on. */
export async function GET(request: NextRequest) {
  // Built from APP_URL: inside a container `request.url` is the bind address.
  const go = (path: string) => {
    const url = new URL(path, env.appUrl);
    // Paths are checked before they are stored; never leave the site regardless.
    return NextResponse.redirect(url.origin === new URL(env.appUrl).origin ? url : new URL("/", env.appUrl));
  };

  const token = request.nextUrl.searchParams.get("token");
  if (!token) return go("/login?error=missing-token");

  const result = await consumeMagicLink(token).catch((error) => {
    if (error instanceof AddressMoved) return "moved" as const;
    throw error;
  });
  if (result === "moved") return go("/login?error=moved");
  if (!result) return go("/login?error=expired");

  const { viewer, redirectTo } = result;
  const home = viewer.role === "ADMIN" ? "/admin" : viewer.track ? "/dashboard" : "/onboarding";
  return go(redirectTo ?? home);
}
