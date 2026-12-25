/**
 * After this long, a run marked "running" was cut off (a restart, a crash)
 * and counts as failed, so it can't block the button for good (research R8).
 * Longer than the server allows any run to take (5 minutes).
 */
export const STALE_RUN = "10 minutes";
