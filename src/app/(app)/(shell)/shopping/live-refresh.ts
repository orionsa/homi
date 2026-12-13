/**
 * The parts of live updates that don't need a browser (spec 005, T009;
 * research R2), so they can be tested on their own.
 */

/** At most one refresh this often, however many changes arrive (research R2). */
export const REFRESH_EVERY_MS = 500;

/**
 * Whether a message on the house's channel is about what the screen shows:
 * any list on Shopping (no `listId`), or that one list. The message holds
 * only ids (migration 0016): `{ list_id, trip_id }`.
 */
export function isForScreen(payload: unknown, listId: string | undefined): boolean {
  if (typeof payload !== "object" || payload === null) return false;
  const changed = (payload as { list_id?: unknown }).list_id;
  if (typeof changed !== "string") return false;
  return listId === undefined || changed === listId;
}

/**
 * Combines bursts: the first call refreshes at once; calls in the next
 * `everyMs` lead to one more refresh when that time is up, so the last
 * change is never missed. `stop` cancels a refresh still waiting.
 */
export function combineBursts(
  refresh: () => void,
  everyMs: number = REFRESH_EVERY_MS,
): { request: () => void; stop: () => void } {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let again = false;

  function rest() {
    timer = setTimeout(() => {
      timer = null;
      if (again) {
        again = false;
        refresh();
        rest();
      }
    }, everyMs);
  }

  return {
    request() {
      if (timer) {
        again = true;
        return;
      }
      refresh();
      rest();
    },
    stop() {
      if (timer) clearTimeout(timer);
      timer = null;
      again = false;
    },
  };
}

/**
 * A refresh only while the phone is online. Offline, Next.js would turn a
 * failed refresh into a full page load, which shows the browser's "no
 * internet" page instead of the list; coming back online refreshes anyway.
 */
export function unlessOffline(
  refresh: () => void,
  isOnline: () => boolean = () => navigator.onLine,
): () => void {
  return () => {
    if (isOnline()) refresh();
  };
}

/**
 * What to do when the house's channel joins. Each join after the first is a
 * reconnect, after which changes may have been missed, so it refreshes. The
 * first join refreshes too unless `catchUpOnFirstJoin` is false: then a
 * change made in the second or so between drawing the screen and joining
 * shows at the next change, wake or visit instead (the home screen, which
 * would otherwise be drawn twice on every visit).
 */
export function onEachJoin(refresh: () => void, catchUpOnFirstJoin: boolean): () => void {
  let joined = false;
  return () => {
    if (joined || catchUpOnFirstJoin) refresh();
    joined = true;
  };
}
