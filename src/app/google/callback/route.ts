import type { NextRequest } from "next/server";

import { getMembership, getSession } from "@/lib/auth";
import { withUserTransaction } from "@/lib/db/transaction";
import { parseEnv, type Env } from "@/lib/env";
import { log } from "@/lib/log";
import {
  connectDrive,
  GoogleCallError,
  googleSettings,
  httpGoogleClient,
  isFixedTestHost,
  isGoogleError,
  isProjectPreview,
  readState,
  sameValue,
  type GoogleSettings,
} from "@/modules/google";

import {
  callbackOn,
  clearCookies,
  EXPORT_PAGE,
  isExportReleased,
  NONCE_COOKIE,
  NOT_CONNECTED_PAGE,
  pageNotFound,
  redirectTo,
  returnAddress,
  VERIFIER_COOKIE,
} from "../round-trip";

/**
 * Google sends the person back here (spec 011, AC-1.2, AC-1.3; research R3;
 * contracts/routes.md).
 *
 * - **Usually** it finishes the connection: every check below must pass, or
 *   nothing is saved and the export screen says "Not connected".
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

  const state = readState(
    request.nextUrl.searchParams.get("state") ?? "",
    settings.tokenKey,
    new Date(),
  );
  const own = new URL(env.appUrl).origin;
  if (state && state.origin !== own && mayPassOnTo(state.origin, env)) {
    const preview = callbackOn(state.origin);
    preview.search = request.nextUrl.search;
    return redirectTo(preview);
  }

  if (!(await isExportReleased())) return pageNotFound();
  const cookieNonce = request.cookies.get(NONCE_COOKIE)?.value;
  const isThisVisit =
    state !== null &&
    state.origin === own &&
    cookieNonce !== undefined &&
    sameValue(state.nonce, cookieNonce);
  const connected = isThisVisit && (await finish(request, env, settings, state.memberId));
  // The two values work once, whatever happened.
  return clearCookies(
    redirectTo(new URL(connected ? EXPORT_PAGE : NOT_CONNECTED_PAGE, env.appUrl)),
    env,
  );
}

/** Only the test environment's fixed address, and only to the project's own previews. */
function mayPassOnTo(origin: string, env: Env): boolean {
  return (
    env.HOMI_ENV === "test" &&
    isFixedTestHost(env.VERCEL_BRANCH_URL) &&
    isProjectPreview(origin, env.VERCEL_BRANCH_URL)
  );
}

/** Trades the code for access and saves it. False when anything is refused. */
async function finish(
  request: NextRequest,
  env: Env,
  settings: GoogleSettings,
  startedBy: string,
): Promise<boolean> {
  // Without a code, the person cancelled (`error=access_denied`).
  const code = request.nextUrl.searchParams.get("code");
  const verifier = request.cookies.get(VERIFIER_COOKIE)?.value;
  const redirectUri = returnAddress(env);
  if (!code || !verifier || !redirectUri) return false;

  // Asked before Google is: the code of someone who may not connect isn't used.
  const user = await getSession();
  const membership = await getMembership();
  if (!user || !membership || membership.member.role === "kid") return false;
  // On a shared computer, someone else may have signed in to Homi meanwhile.
  if (membership.member.id !== startedBy) return false;

  try {
    const { email, refreshToken, filesAllowed } = await httpGoogleClient(settings).exchangeCode(
      code,
      verifier,
      redirectUri,
    );
    // The Drive permission was unticked: that's a refusal too.
    if (!filesAllowed) return false;
    await withUserTransaction(user, (tx) =>
      connectDrive(tx, { email, refreshToken }, settings.tokenKey),
    );
    return true;
  } catch (error) {
    if (!(error instanceof GoogleCallError) && !isGoogleError(error)) throw error;
    log.warn("Google Drive wasn't connected", { code: error.code });
    return false;
  }
}
