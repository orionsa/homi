import { NextResponse, type NextRequest } from "next/server";

import type { Env } from "@/lib/env";
import { isReleased, type Feature } from "@/lib/release";
import {
  isFixedTestHost,
  STATE_MINUTES,
  VISIT_MINUTES,
  type ConnectPurpose,
} from "@/modules/google";

/**
 * What the two addresses of Google's round trip share (spec 011, research R3;
 * spec 013, research R2; spec 015, research R1; the contracts of all three): `/google/connect` sends
 * the person to Google's screen, `/google/callback` takes them back.
 */

/** Kept in the browser meanwhile: what proves the answer belongs to this visit. */
export const NONCE_COOKIE = "homi-google-nonce";
export const VERIFIER_COOKIE = "homi-google-verifier";

const CALLBACK_PATH = "/google/callback";

/** The import's short access to the spreadsheet the adult chose (spec 015, research R2). */
export const IMPORT_COOKIE = "homi-import-visit";
const IMPORT_PATH = "/money/import";

/**
 * The three kinds of visit: the screen each starts from and returns to
 * (`next`, when it goes on to another), and its release switches. The export
 * and the import need money's as well, and the calendar needs tasks': without
 * them there's nothing to send, or nowhere to put it.
 */
const VISITS: Record<
  ConnectPurpose,
  { page: string; next?: string; features: readonly Feature[] }
> = {
  drive: { page: "/money/export", features: ["finance", "export"] },
  calendar: { page: "/profile/google-calendar", features: ["tasks", "calendar"] },
  import: { page: IMPORT_PATH, next: `${IMPORT_PATH}/new`, features: ["finance", "import"] },
};

/** Where a visit ends: connected (or a file chosen), or not (cancelled, refused or gone wrong: nothing was saved, AC-1.3). */
export const pageAfter = (purpose: ConnectPurpose, connected: boolean): string =>
  connected
    ? (VISITS[purpose].next ?? VISITS[purpose].page)
    : `${VISITS[purpose].page}?connect=cancelled`;

export async function isVisitReleased(purpose: ConnectPurpose): Promise<boolean> {
  for (const feature of VISITS[purpose].features) {
    if (!(await isReleased(feature))) return false;
  }
  return true;
}

/**
 * Where Google sends the person back, or null when that isn't known.
 *
 * Google takes only addresses registered in advance, and every preview has
 * its own. So all previews use the fixed test address, which passes the code
 * on. Its address is Preview's VAPID_SUBJECT (docs/runbooks/push-keys.md):
 * a preview can't work it out from its own address when its branch name is long.
 */
export function returnAddress(env: Env): string | null {
  if (env.HOMI_ENV !== "test") return `${env.appUrl}${CALLBACK_PATH}`;
  const subject = env.VAPID_SUBJECT ? new URL(env.VAPID_SUBJECT) : null;
  return subject && isFixedTestHost(subject.host) ? `${subject.origin}${CALLBACK_PATH}` : null;
}

/** The callback on one of the project's previews, for passing the code on. */
export const callbackOn = (origin: string) => new URL(CALLBACK_PATH, origin);

/** The address the browser asked for (see src/lib/same-site.ts for why not nextUrl). */
export function requestHost(request: NextRequest): string | undefined {
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  return host?.split(",")[0]?.trim().toLowerCase();
}

/**
 * Never cached. That the address, with Google's code in it, is told to nobody
 * (`no-referrer`) is set in next.config.ts, whose headers win over these.
 */
function uncached(response: NextResponse): NextResponse {
  response.headers.set("Cache-Control", "no-store");
  return response;
}

export const redirectTo = (address: string | URL) => uncached(NextResponse.redirect(address, 303));
export const pageNotFound = () => uncached(new NextResponse(null, { status: 404 }));

/** Only the address named gets the cookie, and no script can read it. */
const cookieOptions = (env: Env, path = CALLBACK_PATH) => ({
  path,
  httpOnly: true,
  sameSite: "lax" as const,
  // Secure wherever the app is served over https (everywhere but locally).
  secure: env.appUrl.startsWith("https:"),
});

export function setCookies(
  response: NextResponse,
  env: Env,
  { nonce, verifier }: { nonce: string; verifier: string },
): NextResponse {
  const options = { ...cookieOptions(env), maxAge: STATE_MINUTES * 60 };
  response.cookies.set(NONCE_COOKIE, nonce, options);
  response.cookies.set(VERIFIER_COOKIE, verifier, options);
  return response;
}

export function clearCookies(response: NextResponse, env: Env): NextResponse {
  for (const name of [NONCE_COOKIE, VERIFIER_COOKIE]) {
    response.cookies.set(name, "", { ...cookieOptions(env), maxAge: 0 });
  }
  return response;
}

/** Only the import's pages get it, and the browser forgets it when the access ends. */
export function setImportCookie(response: NextResponse, env: Env, value: string): NextResponse {
  response.cookies.set(IMPORT_COOKIE, value, {
    ...cookieOptions(env, IMPORT_PATH),
    maxAge: VISIT_MINUTES * 60,
  });
  return response;
}

/** What takes the cookie back: the same settings, already over. */
export const forgottenImportCookie = (env: Env) => ({
  name: IMPORT_COOKIE,
  value: "",
  ...cookieOptions(env, IMPORT_PATH),
  maxAge: 0,
});
