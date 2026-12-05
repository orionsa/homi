/**
 * The list of toasts on screen, kept outside React so any client code can
 * call `toast()` (spec 001, T033; contracts/ui-components.md). The Toaster
 * in the root layout draws whatever is in it.
 */

export type ToastTone = "neutral" | "success" | "warning" | "danger";

export type ToastAction = {
  /** The button's text, for example "Undo". Also read out by screen readers. */
  label: string;
  onPress: () => void;
};

export type ToastOptions = {
  message: string;
  tone?: ToastTone;
  /** One optional button, such as "Undo". Pressing it also closes the toast. */
  action?: ToastAction;
};

export type ToastItem = {
  id: number;
  message: string;
  tone: ToastTone;
  action?: ToastAction;
  open: boolean;
};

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
 * so there's time to press it. The timer pauses while it's touched or focused.
 */
export function toastDuration(item: Pick<ToastItem, "action">): number {
  return item.action ? 8000 : 5000;
}

/** Toasts are swiped away towards the end of the line: right in English, left in Hebrew. */
export function swipeDirectionFor(dir: "ltr" | "rtl"): "left" | "right" {
  return dir === "rtl" ? "left" : "right";
}
