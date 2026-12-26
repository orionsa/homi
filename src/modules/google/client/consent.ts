import { createHash } from "node:crypto";

import type { ConnectPurpose } from "../rules/state";
import { PERMISSIONS, type GoogleSettings } from "./settings";

/**
 * The address of Google's own screen, where the person agrees (spec 011,
 * research R2). `offline` and `consent` make Google always give a lasting
 * token, which the nightly refresh needs, even on a second connect.
 * `select_account` lets them pick another account than the one they sign in
 * to Homi with.
 *
 * It asks for one permission, the export's or the calendar's, and the account's
 * address (spec 011, AC-6.2; spec 013, AC-6.4). `include_granted_scopes` is left
 * out on purpose, so the two stay separate (spec 013, research R2).
 */
export function consentAddress(
  settings: Pick<GoogleSettings, "clientId" | "consentUrl">,
  {
    purpose,
    redirectUri,
    state,
    verifier,
  }: { purpose: ConnectPurpose; redirectUri: string; state: string; verifier: string },
): string {
  const url = new URL(settings.consentUrl);
  url.search = new URLSearchParams({
    client_id: settings.clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: [PERMISSIONS[purpose], "openid", "email"].join(" "),
    access_type: "offline",
    prompt: "consent select_account",
    state,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
  }).toString();
  return url.href;
}
