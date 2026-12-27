import { NextResponse, type NextRequest } from "next/server";

import { getViewer } from "@/lib/auth";
import { quickSearch } from "@/lib/search";

/** Behind the search box in the workspace. What it finds depends on the role. */
export async function GET(request: NextRequest) {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = request.nextUrl;
  const groups = await quickSearch(viewer, searchParams.get("q") ?? "", searchParams.get("area") === "admin");
  return NextResponse.json({ groups }, { headers: { "Cache-Control": "private, no-store" } });
}
