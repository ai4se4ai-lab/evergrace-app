/** Drops empty query params so Zod's `.optional()` fields stay optional. */
export function stripEmpty(
  input: Record<string, string | string[] | undefined>,
): Record<string, string> {
  const output: Record<string, string> = {};

  for (const [key, value] of Object.entries(input)) {
    const single = Array.isArray(value) ? value[0] : value;
    if (single !== undefined && single !== "") output[key] = single;
  }

  return output;
}

/** Only a video detail path may be carried through the playback sign-in flow. */
export function getVideoReturnPath(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const match = /^\/library\/[a-z0-9_-]{1,128}$/i.exec(value);
  return match?.[0] === value ? value : undefined;
}

export function withVideoReturnPath(page: "/login" | "/onboarding", value: unknown): string {
  const next = getVideoReturnPath(value);
  return next ? `${page}?${new URLSearchParams({ next })}` : page;
}
