/**
 * Which message a failed password sign-in shows (spec 001, AC-1.7, AC-7.8,
 * FR-006, FR-048).
 *
 * - `tooMany`: Supabase refused because of its own limit (HTTP 429). Homi's
 *   own limit (src/lib/sign-in-limit.ts) gives the same answer before
 *   Supabase is even asked.
 * - `invalid`: anything else. A wrong password and an unknown email get the
 *   same answer, so it never reveals who has an account.
 */
export type SignInError = "invalid" | "tooMany";

export function signInError(error: { status?: number }): SignInError {
  return error.status === 429 ? "tooMany" : "invalid";
}
