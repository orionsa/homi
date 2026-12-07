import { createHash, randomBytes } from "node:crypto";

/**
 * Invite link tokens (spec 002, research R5). The link holds 32 random bytes
 * in URL-safe base64; the database keeps only their SHA-256 hash, so a copy
 * of the database holds no working link. Hashing happens only here.
 */

/** A new token for a link. */
export function makeInviteToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Whether a string has the shape of a token (43 URL-safe base64 characters). */
export function isInviteTokenShape(token: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(token);
}

/** The hash stored in identity.invites.token_hash. */
export function hashInviteToken(token: string): Buffer {
  return createHash("sha256").update(token, "utf8").digest();
}
