/**
 * The security headers every page is served with (spec 001, AC-7.4, FR-044;
 * research R13).
 *
 * - The Content Security Policy changes on every request (it carries a fresh
 *   nonce), so the request proxy sets it: see `contentSecurityPolicy` and
 *   src/proxy.ts.
 * - The rest never change, so next.config.ts sets them on every response:
 *   see `STATIC_SECURITY_HEADERS`.
 *
 * Plain-connection requests are redirected to HTTPS by Vercel itself.
 */

/** A fresh, unguessable value for one request's Content Security Policy. */
export function createNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}

export type CspOptions = {
  /** This request's nonce (`createNonce`). */
  nonce: string;
  /** NEXT_PUBLIC_SUPABASE_URL: the only other place the browser may talk to. */
  supabaseUrl: string;
  /** The app's own address. When it's HTTPS, plain-HTTP requests from the page are upgraded. */
  appUrl: string;
  /**
   * `next dev`: React needs `eval` there for its debugging help, and hot
   * reloading adds unsigned styles. Never in a build.
   */
  development: boolean;
};

/**
 * The Content Security Policy: what a page may load and where it may connect.
 *
 * - Scripts and styles run only when they carry this request's nonce, which
 *   Next.js adds to its own tags. `'strict-dynamic'` lets those scripts load
 *   the app's other script files.
 * - The one exception: `style` attributes on elements (`style="…"`) are
 *   allowed (decision #46). Radix writes some into the server's HTML (the
 *   Checkbox, for one), and a nonce can't be put on an attribute. They can
 *   only change how one element looks: they can't run code, load scripts or
 *   add style rules, and images still come only from the app.
 * - The browser may talk only to the app itself and to Supabase (the https
 *   address and its wss twin for live updates).
 * - No page can be shown inside another site's frame.
 * - The one service worker, /sw.js, comes from the app itself (spec 008,
 *   R2). It's named here because `'strict-dynamic'` makes browsers ignore
 *   `'self'` in script-src, which they'd otherwise use for workers.
 */
export function contentSecurityPolicy({
  nonce,
  supabaseUrl,
  appUrl,
  development,
}: CspOptions): string {
  const supabase = new URL(supabaseUrl).origin;
  const supabaseSocket = supabase.replace(/^http/, "ws");
  const directives = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${development ? " 'unsafe-eval'" : ""}`,
    // `next dev` injects unsigned <style> tags for hot reloading; builds sign theirs.
    development ? "style-src 'self' 'unsafe-inline'" : `style-src 'self' 'nonce-${nonce}'`,
    // Style attributes only; <style> tags still need the nonce (decision #46).
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    `connect-src 'self' ${supabase} ${supabaseSocket}`,
    "object-src 'none'",
    "base-uri 'self'",
    // Sign-in forms post here, and Google sign-in continues on Supabase.
    `form-action 'self' ${supabase}`,
    "frame-ancestors 'none'",
    "worker-src 'self'",
  ];
  if (new URL(appUrl).protocol === "https:") directives.push("upgrade-insecure-requests");
  return directives.join("; ");
}

/** Browser features Homi doesn't use, switched off for every page. */
const UNUSED_FEATURES = [
  "accelerometer",
  "autoplay",
  "bluetooth",
  "browsing-topics",
  "camera",
  "display-capture",
  "geolocation",
  "gyroscope",
  "hid",
  "magnetometer",
  "microphone",
  "midi",
  "payment",
  "serial",
  "usb",
];

/** Headers that are the same on every response (next.config.ts). */
export const STATIC_SECURITY_HEADERS: { key: string; value: string }[] = [
  // Browsers use HTTPS only for two years, subdomains included (ignored on plain-HTTP localhost).
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: UNUSED_FEATURES.map((name) => `${name}=()`).join(", ") },
  // For old browsers that ignore the policy's frame-ancestors.
  { key: "X-Frame-Options", value: "DENY" },
];
