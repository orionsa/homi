import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { isProduction, parseEnv } from "@/lib/env";
import { REQUEST_PATH_HEADER } from "@/lib/request-path";
import { safeNext, signInUrl } from "@/lib/safe-next";
import { contentSecurityPolicy, createNonce } from "@/lib/security-headers";

/**
 * The request proxy (Next.js 16's replacement for middleware; research R3).
 * Runs before every page and API request:
 *
 * 1. Keeps the Supabase session fresh (renews its cookies when needed).
 * 2. Sends signed-out visitors to /sign-in?next=<where they were going>
 *    (AC-1.1), except on the public addresses below. At "/" they see the
 *    public homepage instead (spec 004, AC-1.1), without a redirect, so the
 *    app's main address is its homepage, as Google requires.
 * 3. Sends signed-in visitors away from /sign-in, to `next` or home.
 * 4. Marks signed-in pages "no-store", so the browser's Back button can't
 *    show them after signing out (AC-1.5, FR-004).
 * 5. Passes the address on to the page (REQUEST_PATH_HEADER).
 * 6. Sets this request's Content Security Policy, with a fresh nonce, on the
 *    request (Next.js reads the nonce from it and adds it to its own scripts
 *    and styles) and on the response (AC-7.4). The other security headers are
 *    in next.config.ts.
 * 7. In production, answers "page not found" for every developer address,
 *    before anything else runs (AC-7.5, FR-045). Each developer page also
 *    checks for itself, so a page is hidden even if this list misses it.
 *
 * A document's file (`/document-files/...`, spec 010, AC-8.2) gets neither
 * "no-store" nor the page policy: it sets its own private cache and, for a
 * PDF, a "sandbox" policy. Photos don't pass here at all, by their extension,
 * and neither do the scheduled jobs (`config` below).
 */

/** Reachable without signing in (contracts/routes.md). */
const PUBLIC_PATHS = [
  /^\/sign-in$/,
  /^\/welcome$/, // the public homepage, shown at "/" to signed-out visitors (spec 004)
  /^\/privacy$/, // the privacy page (spec 004)
  /^\/terms$/, // the terms of use (spec 004)
  /^\/language$/, // the language switch before sign-in (spec 004)
  /^\/auth\/callback$/,
  // Google's answer about Drive (spec 011): checks who's signed in itself, so
  // the one-time code is never put in a sign-in address.
  /^\/google\/callback$/,
  /^\/api\/health$/,
  /^\/dev\//, // developer pages; page-not-found in production (below)
];

export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some((pattern) => pattern.test(pathname));
}

/** Developer pages: local and test only (contracts/routes.md). */
const DEVELOPER_PATHS = /^\/dev(\/|$)/;

export function isDeveloperPath(pathname: string): boolean {
  return DEVELOPER_PATHS.test(pathname);
}

/**
 * Where production sends developer addresses: an address that can never be a
 * page, because Next.js never makes a page from a folder whose name starts
 * with "_". Next.js then answers its usual translated "page not found", with
 * a 404 status, locally and on Vercel alike.
 *
 * Not Next.js's own `/_not-found`: Vercel serves that address as an ordinary
 * page, with status 200 (found in the T039 release check).
 */
export const NOT_FOUND_ADDRESS = "/_page-not-found";

export async function proxy(request: NextRequest) {
  const path = `${request.nextUrl.pathname}${request.nextUrl.search}`;
  const isDocumentFile = request.nextUrl.pathname.startsWith("/document-files/");
  const env = parseEnv(process.env);
  const csp = contentSecurityPolicy({
    nonce: createNonce(),
    supabaseUrl: env.NEXT_PUBLIC_SUPABASE_URL,
    appUrl: env.appUrl,
    development: process.env.NODE_ENV === "development",
  });

  // Each time Supabase renews the session cookies, the request continues with
  // the new ones and the response sends them to the browser.
  const forward = () => {
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set(REQUEST_PATH_HEADER, path);
    requestHeaders.set("Content-Security-Policy", csp);
    const next = NextResponse.next({ request: { headers: requestHeaders } });
    if (!isDocumentFile) next.headers.set("Content-Security-Policy", csp);
    return next;
  };

  if (isProduction(env) && isDeveloperPath(request.nextUrl.pathname)) {
    // Shows the app's own translated "page not found", with a 404 status.
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set("Content-Security-Policy", csp);
    const notFound = NextResponse.rewrite(new URL(NOT_FOUND_ADDRESS, request.url), {
      request: { headers: requestHeaders },
    });
    notFound.headers.set("Content-Security-Policy", csp);
    return notFound;
  }

  let response = forward();
  const supabase = createServerClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (cookiesToSet) => {
          for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
          response = forward();
          for (const { name, value, options } of cookiesToSet)
            response.cookies.set(name, value, options);
        },
      },
    },
  );
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const redirectTo = (target: string) => {
    const redirect = NextResponse.redirect(new URL(target, request.url));
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    redirect.headers.set("Cache-Control", "no-store");
    redirect.headers.set("Content-Security-Policy", csp);
    return redirect;
  };

  // The public homepage, at "/" itself (spec 004): same headers and cookies
  // as any other page.
  const showWelcome = () => {
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set(REQUEST_PATH_HEADER, path);
    requestHeaders.set("Content-Security-Policy", csp);
    const welcome = NextResponse.rewrite(new URL("/welcome", request.url), {
      request: { headers: requestHeaders },
    });
    for (const cookie of response.cookies.getAll()) welcome.cookies.set(cookie);
    welcome.headers.set("Content-Security-Policy", csp);
    return welcome;
  };

  const pathname = request.nextUrl.pathname;
  // A server action posts to the page's own address. It isn't redirected
  // here: the action itself answers "signed out", so the form can warn about
  // unsaved input first (src/lib/auth.ts, userForAction).
  const isServerAction = request.method === "POST" && request.headers.has("next-action");

  if (!user) {
    if (pathname === "/" && !isServerAction) return showWelcome();
    if (isPublicPath(pathname) || isServerAction) return response;
    return redirectTo(signInUrl(path));
  }

  if (pathname === "/sign-in" || pathname === "/welcome") {
    return redirectTo(safeNext(request.nextUrl.searchParams.get("next")));
  }

  if (!isDocumentFile) response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = {
  // Everything except Next.js's own files and static files (images, icons, the
  // manifest), the service worker, which a signed-out phone must still get (spec 008, R2), and
  // the scheduled jobs: nobody is signed in there, they check their own secret, and they run
  // often enough for this to count against Vercel's free plan (decision #110). Telegram's calls
  // (spec 016) are left out for the same reasons.
  matcher: [
    "/((?!api/jobs/|api/telegram$|_next/static|_next/image|favicon\\.ico|sw\\.js$|.*\\.(?:png|jpg|jpeg|svg|ico|webp|webmanifest|txt)$).*)",
  ],
};
