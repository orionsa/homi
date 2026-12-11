/**
 * Refreshing the screen being shown and knowing when it's done (spec 006,
 * AC-3.2): "Undo" keeps saying "Undoing…" until the record is back on the
 * screen. The frame (ShellClient), which stays on screen while screens
 * change, does the refresh; a button that started the undo may be gone by
 * then (deleting moved to another screen).
 */
type Refresher = () => Promise<void>;

let current: Refresher | null = null;

/** The frame registers its refresher while it's on screen. */
export function setScreenRefresher(refresher: Refresher | null): void {
  current = refresher;
}

/**
 * Refreshes the screen being shown with the server's data; resolves when the
 * new screen is shown (at the latest after `limitMs`, so nothing waits forever).
 */
export function refreshScreen(limitMs = 15_000): Promise<void> {
  if (!current) return Promise.resolve();
  return Promise.race([current(), new Promise<void>((resolve) => setTimeout(resolve, limitMs))]);
}
