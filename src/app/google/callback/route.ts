import type { NextRequest } from "next/server";

import { getMembership, getSession } from "@/lib/auth";
import { removeCalendarsAfterResponse } from "@/lib/calendar/remove-after";
import { syncHouseCalendarsAfterResponse } from "@/lib/calendar/sync-after";
import { withUserTransaction, type SignedInUser } from "@/lib/db/transaction";
import { parseEnv, type Env } from "@/lib/env";
import { log } from "@/lib/log";
import {
  connectCalendar,
  connectDrive,
  GoogleCallError,
  googleSettings,
  httpGoogleClient,
  isFixedTestHost,
  isGoogleError,
  isProjectPreview,
  purposeOf,
  readState,
  sameValue,
  sealVisit,
  type ConnectionPurpose,
  type ConnectState,
  type GoogleSettings,
} from "@/modules/google";

import {
  callbackOn,
  clearCookies,
  isVisitReleased,
  NONCE_COOKIE,
  pageAfter,
  pageNotFound,
  redirectTo,
  returnAddress,
  setImportCookie,
  VERIFIER_COOKIE,
} from "../round-trip";

/** The first sync goes on after the answer (spec 013, AC-1.5). */
export const maxDuration = 300;

/**
 * Google sends the person back here (spec 011, AC-1.2, AC-1.3, research R3;
 * spec 013, AC-1.2, AC-1.3, research R2; contracts/routes.md of both).
 *
 * - **Usually** it finishes the connection: every check below must pass, or
 *   nothing is saved and the screen they came from says "Not connected".
 *   The signed `state` says what the visit was for: which connection to save,
 *   whose switches count, and which screen to return to.
 * - **For an import** (spec 015, research R2) nothing is saved: the access to
 *   the spreadsheet the adult chose goes into a cookie of their own browser.
 * - **On the fixed test address**, an answer for another preview is passed on
 *   to it unchanged. Nobody needs to be signed in to Homi there: the answer
 *   is useless without the cookies on the preview the person started from.
 *
 * It's a public address for the request proxy (src/proxy.ts), so Google's
 * code never ends up in a sign-in address. It checks who's signed in itself.
 */
export async function GET(request: NextRequest) {
  const env = parseEnv(process.env);
  const settings = googleSettings(env);
  if (!settings) return pageNotFound();

  const signed = request.nextUrl.searchParams.get("state") ?? "";
  const state = readState(signed, settings.tokenKey, new Date());
  const own = new URL(env.appUrl).origin;
  if (state && state.origin !== own && mayPassOnTo(state.origin, env)) {
    const preview = callbackOn(state.origin);
    preview.search = request.nextUrl.search;
    return redirectTo(preview);
  }

  const purpose = purposeOf(signed, settings.tokenKey);
  if (!(await isVisitReleased(purpose))) return pageNotFound();
  const cookieNonce = request.cookies.get(NONCE_COOKIE)?.value;
  const isThisVisit =
    state !== null &&
    state.origin === own &&
    cookieNonce !== undefined &&
    sameValue(state.nonce, cookieNonce);
  const result = isThisVisit ? await finish(request, env, settings, state) : REFUSED;
  // The two values work once, whatever happened.
  const response = clearCookies(
    redirectTo(new URL(pageAfter(purpose, result.done), env.appUrl)),
    env,
  );
  return result.visit ? setImportCookie(response, env, result.visit) : response;
}

/** Only the test environment's fixed address, and only to the project's own previews. */
function mayPassOnTo(origin: string, env: Env): boolean {
  return (
    env.HOMI_ENV === "test" &&
    isFixedTestHost(env.VERCEL_BRANCH_URL) &&
    isProjectPreview(origin, env.VERCEL_BRANCH_URL)
  );
}

/** What saves each kind of connection. */
const SAVE = { drive: connectDrive, calendar: connectCalendar };

/** Whether it worked, and, for an import, the encrypted access for its cookie. */
type Result = { done: boolean; visit?: string };
const REFUSED: Result = { done: false };

/** Trades the code for access, and keeps it where that kind of visit does. */
async function finish(
  request: NextRequest,
  env: Env,
  settings: GoogleSettings,
  { memberId: startedBy, purpose }: ConnectState,
): Promise<Result> {
  // Without a code, the person cancelled (`error=access_denied`).
  const code = request.nextUrl.searchParams.get("code");
  const verifier = request.cookies.get(VERIFIER_COOKIE)?.value;
  const redirectUri = returnAddress(env);
  if (!code || !verifier || !redirectUri) return REFUSED;

  // Asked before Google is: the code of someone who may not connect isn't used.
  const user = await getSession();
  const membership = await getMembership();
  if (!user || !membership || membership.member.role === "kid") return REFUSED;
  // On a shared computer, someone else may have signed in to Homi meanwhile.
  if (membership.member.id !== startedBy) return REFUSED;

  const exchange = { code, verifier, redirectUri };
  try {
    if (purpose === "import") {
      const fileId = chosenFile(request);
      return fileId ? await openImport(settings, exchange, fileId, startedBy) : REFUSED;
    }
    if (!(await connect(settings, exchange, purpose, user))) return REFUSED;
    if (purpose === "calendar") {
      // Another Google account than before: the first one's calendar goes (research R2).
      removeCalendarsAfterResponse();
      syncHouseCalendarsAfterResponse(membership.house.id);
    }
    return { done: true };
  } catch (error) {
    if (!(error instanceof GoogleCallError) && !isGoogleError(error)) throw error;
    log.warn("Google wasn't connected", { for: purpose, code: error.code });
    return REFUSED;
  }
}

type Exchange = { code: string; verifier: string; redirectUri: string };

/** Saves a lasting connection. False when the permission was unticked: that's a refusal too. */
async function connect(
  settings: GoogleSettings,
  { code, verifier, redirectUri }: Exchange,
  purpose: ConnectionPurpose,
  user: SignedInUser,
): Promise<boolean> {
  const { email, refreshToken, allowed } = await httpGoogleClient(settings).exchangeCode(
    code,
    verifier,
    redirectUri,
    purpose,
  );
  if (!allowed) return false;
  await withUserTransaction(user, (tx) =>
    SAVE[purpose](tx, { email, refreshToken }, settings.tokenKey),
  );
  return true;
}

/** The one spreadsheet the adult chose, or null for none or several. */
function chosenFile(request: NextRequest): string | null {
  const chosen = request.nextUrl.searchParams.getAll("picked_file_ids");
  // The same shape as everywhere else; a list of several doesn't have it.
  return chosen.length === 1 && /^[A-Za-z0-9_-]{20,100}$/.test(chosen[0]!) ? chosen[0]! : null;
}

/** An import's short access, for the cookie. Nothing is saved on the server. */
async function openImport(
  settings: GoogleSettings,
  { code, verifier, redirectUri }: Exchange,
  fileId: string,
  memberId: string,
): Promise<Result> {
  const grant = await httpGoogleClient(settings).exchangeForVisit(code, verifier, redirectUri);
  if (!grant.allowed) return REFUSED;
  const visit = sealVisit({ ...grant, fileId, memberId }, settings.tokenKey, new Date());
  if (!visit) {
    log.error("Google's access is too long for the import's cookie");
    return REFUSED;
  }
  return { done: true, visit };
}
