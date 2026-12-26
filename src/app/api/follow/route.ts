import { NextResponse, type NextRequest } from "next/server";

import { setFollow } from "@/actions/member";
import { getViewer } from "@/lib/auth";

/** POST follows, DELETE unfollows. Both are safe to repeat. */
const handler = (following: boolean) => async (request: NextRequest) => {
  if (!(await getViewer())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const result = await setFollow({ ...(await request.json()), following });
    return NextResponse.json(result, { status: result.ok ? 200 : 403 });
  } catch {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }
};

export const POST = handler(true);
export const DELETE = handler(false);
