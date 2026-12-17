/**
 * When a failed send to one device is tried again (spec 008, research R4;
 * FR-016). A push service that is busy (429) or failing (5xx) gets the
 * notification again 1, 5, 15 and 60 minutes after each failure; after the
 * fifth attempt it's given up, with the last error recorded. A device the
 * push service says is gone (404, 410) is never retried: it's dropped.
 * Pure.
 */

/** Minutes to wait after the 1st, 2nd, 3rd and 4th failed attempt. */
export const RETRY_MINUTES = [1, 5, 15, 60] as const;

/** At most this many attempts per notification and device (`deliveries.attempts`, 0–5). */
export const MAX_ATTEMPTS = RETRY_MINUTES.length + 1;

/**
 * The next attempt after `attempts` attempts have failed, the last at
 * `failedAt`; null when there's no more (the 5th failed).
 */
export function nextAttemptAt(attempts: number, failedAt: Date): Date | null {
  if (!Number.isInteger(attempts) || attempts < 1 || attempts >= MAX_ATTEMPTS) return null;
  return new Date(failedAt.getTime() + RETRY_MINUTES[attempts - 1]! * 60_000);
}
