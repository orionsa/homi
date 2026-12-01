/**
 * Where to go after signing in (spec 001, AC-1.1). The address comes from the
 * `next` query parameter, which anyone can write into a link, so only paths
 * on this site are accepted: never another site ("//evil.com",
 * "https://evil.com", "/\evil.com"), never control characters, and never the
 * sign-in page itself (no loops). Anything else gives `fallback`.
 */
export function safeNext(value: unknown, fallback = "/"): string {
  if (typeof value !== "string" || value.length === 0 || value.length > 2048) return fallback;
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return fallback;
  if (/[\u0000-\u001f\u007f]/.test(value)) return fallback;
  const base = "http://homi.invalid";
  let url: URL;
  try {
    url = new URL(value, base);
  } catch {
    return fallback;
  }
  if (url.origin !== base) return fallback;
  if (url.pathname === "/sign-in" || url.pathname.startsWith("/auth/")) return fallback;
  return `${url.pathname}${url.search}${url.hash}`;
}

/** The sign-in page, coming back to `next` afterwards. */
export function signInUrl(next: string): string {
  const target = safeNext(next);
  return target === "/" ? "/sign-in" : `/sign-in?next=${encodeURIComponent(target)}`;
}
