import { createHash } from "node:crypto";

import { DRIVE_FILE_SCOPE, type GoogleSettings } from "./settings";

/** Everything Homi asks for: the files it makes, and the account's address (AC-6.2). */
export const SCOPES = [DRIVE_FILE_SCOPE, "openid", "email"] as const;

/**
 * The address of Google's own screen, where the person agrees (spec 011,
 * research R2). `offline` and `consent` make Google always give a lasting
 * token, which the nightly refresh needs, even on a second connect.
 * `select_account` lets them pick another account than the one they sign in
 * to Homi with.
 */
export function consentAddress(
  settings: Pick<GoogleSettings, "clientId" | "consentUrl">,
  { redirectUri, state, verifier }: { redirectUri: string; state: string; verifier: string },
): string {
  const url = new URL(settings.consentUrl);
  url.search = new URLSearchParams({
    client_id: settings.clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent select_account",
    state,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
  }).toString();
  return url.href;
}
