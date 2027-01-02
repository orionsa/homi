import { z } from "zod";

import { open, seal, TokenUnreadableError, type TokenBinding } from "./token-crypto";

/**
 * An import's short access to the one spreadsheet the adult chose (spec 015,
 * research R2, AC-7.3). It's never saved on the server: it travels in a cookie
 * of their own browser, encrypted, and ends within the hour. Pure: the key and
 * the time are passed in.
 *
 * It's encrypted for one member and under its own label, so neither another
 * member's value nor a stored token of the export's opens here.
 */

/** Shorter than Google's hour, so Homi stops before Google does. */
export const VISIT_MINUTES = 50;

/** A browser keeps about 4 KB for a cookie, its name and settings included. */
export const MAX_VISIT_LENGTH = 3_800;

export type Visit = { accessToken: string; fileId: string };

const contentSchema = z.object({
  accessToken: z.string().min(1),
  fileId: z.string().min(1),
  /** In milliseconds. */
  until: z.number().int(),
});

/** One visit at a time, so there's no connection to name. */
const bindingOf = (memberId: string): TokenBinding => ({
  purpose: "import",
  connectionId: "visit",
  memberId,
});

/** The cookie's value, or null when a browser wouldn't keep it. */
export function sealVisit(
  {
    accessToken,
    fileId,
    memberId,
    expiresAt,
  }: Visit & { memberId: string; /** When Google's access ends. */ expiresAt: Date },
  key: Buffer,
  now: Date,
): string | null {
  const until = Math.min(expiresAt.getTime(), now.getTime() + VISIT_MINUTES * 60_000);
  const content = JSON.stringify({ accessToken, fileId, until });
  const value = seal(content, key, bindingOf(memberId)).toString("base64url");
  return value.length > MAX_VISIT_LENGTH ? null : value;
}

/** What a cookie of ours holds, or null when it's changed, ended or someone else's. */
export function openVisit(
  value: string,
  { memberId, now }: { memberId: string; now: Date },
  key: Buffer,
): Visit | null {
  let content: unknown;
  try {
    content = JSON.parse(open(Buffer.from(value, "base64url"), key, bindingOf(memberId)));
  } catch (error) {
    if (error instanceof TokenUnreadableError || error instanceof SyntaxError) return null;
    throw error;
  }
  const visit = contentSchema.safeParse(content).data;
  if (!visit || now.getTime() >= visit.until) return null;
  return { accessToken: visit.accessToken, fileId: visit.fileId };
}
