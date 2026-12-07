import { isInviteTokenShape } from "@/modules/identity";

const LINK = /\/join\/([A-Za-z0-9_-]{43})(?![A-Za-z0-9_-])/;

/**
 * The invite token in what someone pasted (spec 002, AC-2.7): a whole link,
 * the message it came in ("Join our house on Homi: https://…/join/…"), or the
 * token alone. Null when there's none. Only the token is kept, so the page
 * that opens is always this site's own /join/<token>.
 */
export function tokenFromPasted(text: string): string | null {
  const pasted = text.trim();
  if (isInviteTokenShape(pasted)) return pasted;
  return LINK.exec(pasted)?.[1] ?? null;
}
