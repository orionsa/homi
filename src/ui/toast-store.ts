/**
 * The list of toasts on screen, kept outside React so any client code can
 * call `toast()` (spec 001, T033; contracts/ui-components.md). The Toaster
 * in the root layout draws whatever is in it.
 */

export type ToastTone = "neutral" | "success" | "warning" | "danger";

export type ToastAction = {
  /** The button's text, for example "Undo". Also read out by screen readers. */
  label: string;
  /**
   * What pressing it does. Gets the toast's id, so it can show the outcome
   * with `updateToast` (spec 006, AC-3.2).
   */
  onPress: (toastId: number) => unknown;
  /**
   * Shown while `onPress` runs, for example "Undoing…". With it, pressing the
   * button keeps the toast open, with no timer, until `onPress` updates it
   * with the outcome. Without it, pressing the button closes the toast.
   */
  pendingLabel?: string;
};

export type ToastOptions = {
  message: string;
  tone?: ToastTone;
  /** One optional button, such as "Undo". */
  action?: ToastAction;
};

export type ToastItem = {
  id: number;
  message: string;
  tone: ToastTone;
  action?: ToastAction;
  /** Its action is running: it stays open and its timer is stopped. */
  pending?: boolean;
  open: boolean;
};

export type ToastChanges = Partial<Pick<ToastItem, "message" | "tone" | "action" | "pending">>;

/** At most this many toasts at once; a new one pushes the oldest out. */
export const MAX_TOASTS = 3;

let toasts: readonly ToastItem[] = [];
let nextId = 1;
const listeners = new Set<() => void>();

function update(next: readonly ToastItem[]): void {
  toasts = next;
  for (const listener of listeners) listener();
}

/** Shows a short message at the bottom of the screen. Returns its id. */
export function toast({ message, tone = "neutral", action }: ToastOptions): number {
  const id = nextId;
  nextId += 1;
  update([...toasts, { id, message, tone, action, open: true }].slice(-MAX_TOASTS));
  return id;
}

/** Starts closing a toast (it animates out, then `removeToast` drops it). */
export function closeToast(id: number): void {
  update(toasts.map((item) => (item.id === id ? { ...item, open: false } : item)));
}

/**
 * Changes a toast on screen: its message, tone, button or pending state
 * (spec 006, research R10). A toast that is no longer pending gets its timer
 * back, so it closes after the usual time. Does nothing if it's gone.
 */
export function updateToast(id: number, changes: ToastChanges): void {
  update(
    toasts.map((item) => {
      if (item.id !== id) return item;
      const next: ToastItem = { ...item, ...changes };
      // `action: undefined` takes the button away.
      if ("action" in changes && changes.action === undefined) delete next.action;
      if (!next.pending) delete next.pending;
      return next;
    }),
  );
}

/**
 * Pressing a toast's button. With a pending label, the toast stays open
 * showing it, with no timer, while the action runs; the action then shows the
 * outcome with `updateToast`. If the action fails without doing so, the toast
 * gets its timer back. Without a pending label, the toast closes.
 */
export function pressToastAction(id: number): void {
  const item = toasts.find((candidate) => candidate.id === id);
  const action = item?.action;
  if (!action) return;
  if (!action.pendingLabel) {
    closeToast(id);
    void action.onPress(id);
    return;
  }
  updateToast(id, { message: action.pendingLabel, action: undefined, pending: true });
  void Promise.resolve()
    .then(() => action.onPress(id))
    // A failure is the action's to report (with updateToast); here the toast
    // only gets its timer back.
    .catch(() => undefined)
    .finally(() => {
      if (toasts.find((candidate) => candidate.id === id)?.pending) {
        updateToast(id, { pending: false });
      }
    });
}

export function removeToast(id: number): void {
  update(toasts.filter((item) => item.id !== id));
}

export function subscribeToToasts(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function currentToasts(): readonly ToastItem[] {
  return toasts;
}

/**
 * How long a toast stays, in milliseconds. One with a button stays longer,
 * so there's time to press it; one whose action is running has no timer
 * (Infinity). The timer pauses while it's touched or focused.
 */
export function toastDuration(item: Pick<ToastItem, "action" | "pending">): number {
  if (item.pending) return Infinity;
  return item.action ? 8000 : 5000;
}

/** Toasts are swiped away towards the end of the line: right in English, left in Hebrew. */
export function swipeDirectionFor(dir: "ltr" | "rtl"): "left" | "right" {
  return dir === "rtl" ? "left" : "right";
}
