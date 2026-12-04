import "server-only";

import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Whether an `Authorization` header carries the job secret (spec 001, T026;
 * contracts/routes.md).
 *
 * Compared in constant time, so the time an answer takes says nothing about
 * how much of a guess was right. Both sides are hashed first, which makes
 * them the same length: comparing different lengths would end early.
 */
export function isJobSecret(authorization: string | null, secret: string): boolean {
  const match = /^Bearer (.+)$/.exec(authorization ?? "");
  const given = createHash("sha256")
    .update(match?.[1] ?? "")
    .digest();
  const expected = createHash("sha256").update(secret).digest();
  return timingSafeEqual(given, expected) && match !== null && secret.length > 0;
}
