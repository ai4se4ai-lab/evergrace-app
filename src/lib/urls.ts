/**
 * Returns `path` if it stays on this site, otherwise null. Browsers treat
 * `//host` and `/\host` as another origin and strip control characters, so a
 * leading slash alone proves nothing.
 */
export function safePath(path: string | null | undefined): string | null {
  if (!path || !path.startsWith("/") || /[\u0000-\u001f\\]/.test(path)) return null;
  const base = "http://site.invalid";
  try {
    const url = new URL(path, base);
    if (url.origin !== base) return null;
    const tidied = `${url.pathname}${url.search}${url.hash}`;
    // Removing dot segments can turn `/.//host` into `//host`.
    return tidied.startsWith("//") ? null : tidied;
  } catch {
    return null;
  }
}

export function withQuery(path: string, params: Record<string, string>): string {
  const query = new URLSearchParams(params).toString();
  return `${path}${path.includes("?") ? "&" : "?"}${query}`;
}
