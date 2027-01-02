import { randomBytes } from "node:crypto";

import type { NextRequest } from "next/server";

import { getMembership } from "@/lib/auth";
import { parseEnv } from "@/lib/env";
import { log } from "@/lib/log";
import {
  chooseSpreadsheetAddress,
  consentAddress,
  googleSettings,
  signState,
  type ConnectPurpose,
} from "@/modules/google";

import {
  isVisitReleased,
  pageNotFound,
  redirectTo,
  requestHost,
  returnAddress,
  setCookies,
} from "../round-trip";

/** What the visit is for: `?for=calendar`, `?for=import`, or the export without it. Null for anything else. */
function purposeAsked(request: NextRequest): ConnectPurpose | null {
  const asked = request.nextUrl.searchParams.getAll("for");
  if (asked.length === 0) return "drive";
  const [only, ...more] = asked;
  return more.length === 0 && (only === "calendar" || only === "import") ? only : null;
}

/**
 * "Connect Google Drive" (spec 011, AC-1.2) and "Connect Google Calendar"
 * (spec 013, AC-1.2; contracts/routes.md of both), and "Choose a spreadsheet"
 * (spec 015, AC-1.1): remembers two random values in the browser and sends the
 * person to Google's screen, which asks for that one permission, or to
 * Google's file chooser. For a signed-in adult; anyone else gets "not found".
 */
export async function GET(request: NextRequest) {
  const env = parseEnv(process.env);
  const settings = googleSettings(env);
  const purpose = purposeAsked(request);
  if (!settings || !purpose || !(await isVisitReleased(purpose))) return pageNotFound();
  const membership = await getMembership();
  if (!membership || membership.member.role === "kid") return pageNotFound();

  // The cookies must be on the address Google's answer ends up at: a preview
  // also answers on addresses of its own for each deployment.
  if (requestHost(request) !== new URL(env.appUrl).host) {
    const own = new URL("/google/connect", env.appUrl);
    if (purpose !== "drive") own.searchParams.set("for", purpose);
    return redirectTo(own);
  }
  const redirectUri = returnAddress(env);
  if (!redirectUri) {
    log.error("Google can't be connected here: VAPID_SUBJECT isn't the fixed test address");
    return pageNotFound();
  }

  const nonce = randomBytes(32).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  const origin = new URL(env.appUrl).origin;
  const state = signState(
    { nonce, memberId: membership.member.id, origin, purpose },
    settings.tokenKey,
    new Date(),
  );
  const visit = { redirectUri, state, verifier };
  const address =
    purpose === "import"
      ? chooseSpreadsheetAddress(settings, visit)
      : consentAddress(settings, { purpose, ...visit });
  return setCookies(redirectTo(address), env, { nonce, verifier });
}
