import { randomBytes } from "node:crypto";

import type { NextRequest } from "next/server";

import { getMembership } from "@/lib/auth";
import { parseEnv } from "@/lib/env";
import { log } from "@/lib/log";
import { consentAddress, googleSettings, signState } from "@/modules/google";

import {
  isExportReleased,
  pageNotFound,
  redirectTo,
  requestHost,
  returnAddress,
  setCookies,
} from "../round-trip";

/**
 * "Connect Google Drive" (spec 011, AC-1.2; contracts/routes.md): remembers
 * two random values in the browser and sends the person to Google's screen.
 * For a signed-in adult; anyone else gets "not found".
 */
export async function GET(request: NextRequest) {
  const env = parseEnv(process.env);
  const settings = googleSettings(env);
  if (!settings || !(await isExportReleased())) return pageNotFound();
  const membership = await getMembership();
  if (!membership || membership.member.role === "kid") return pageNotFound();

  // The cookies must be on the address Google's answer ends up at: a preview
  // also answers on addresses of its own for each deployment.
  if (requestHost(request) !== new URL(env.appUrl).host) {
    return redirectTo(new URL("/google/connect", env.appUrl));
  }
  const redirectUri = returnAddress(env);
  if (!redirectUri) {
    log.error("Google Drive can't be connected here: VAPID_SUBJECT isn't the fixed test address");
    return pageNotFound();
  }

  const nonce = randomBytes(32).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  const origin = new URL(env.appUrl).origin;
  const state = signState(
    { nonce, memberId: membership.member.id, origin, purpose: "drive" },
    settings.tokenKey,
    new Date(),
  );
  const address = consentAddress(settings, {
    purpose: "drive",
    redirectUri,
    state,
    verifier,
  });
  return setCookies(redirectTo(address), env, { nonce, verifier });
}
