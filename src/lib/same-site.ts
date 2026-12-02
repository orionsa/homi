/**
 * Whether a form post came from a page on this site (FR-004: another site
 * can't sign anyone out). Browsers send an Origin header with every form
 * post; it must name the same host the request was sent to. A post without
 * Origin isn't a browser form on another site, so it's allowed.
 *
 * The host comes from the request's headers (x-forwarded-host first, then
 * host), the same way Next.js checks server actions. Not from
 * request.nextUrl: the development server always reports "localhost:3000"
 * there, even when the app was opened at 127.0.0.1 or from a phone on the
 * network, which refused every sign-out from those addresses.
 */
export function isSameSitePost(headers: Headers): boolean {
  const origin = headers.get("origin");
  if (origin === null) return true;
  const host = (headers.get("x-forwarded-host") ?? headers.get("host"))?.split(",")[0]?.trim();
  if (!host) return false;
  try {
    return new URL(origin).host === host.toLowerCase();
  } catch {
    // "null" (a sandboxed page or a privacy-sensitive redirect) or garbage.
    return false;
  }
}
