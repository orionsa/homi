"use client";

import { CircleCheck, CircleExclamationPoint, TriangleExclamationPoint } from "lucide-react";
import { Direction } from "radix-ui";
import { useSyncExternalStore } from "react";

import { Spinner } from "../icons";
import { cn } from "../lib/utils";
import { Button as ButtonPrimitive } from "../primitives/button";
import {
  Toast as ToastPrimitive,
  ToastDescription,
  ToastProvider,
  ToastViewport,
} from "../primitives/toast";
import {
  closeToast,
  currentToasts,
  pressToastAction,
  removeToast,
  subscribeToToasts,
  swipeDirectionFor,
  toastDuration,
  type ToastItem,
  type ToastTone,
} from "../toast-store";

export {
  toast,
  updateToast,
  type ToastAction,
  type ToastChanges,
  type ToastOptions,
  type ToastTone,
} from "../toast-store";

const toneIcon: Record<ToastTone, { icon: typeof CircleCheck; className: string } | null> = {
  neutral: null,
  success: { icon: CircleCheck, className: "text-success" },
  warning: { icon: TriangleExclamationPoint, className: "text-warning" },
  danger: { icon: CircleExclamationPoint, className: "text-danger" },
};

const noToasts: readonly ToastItem[] = [];
const subscribeNever = () => () => undefined;

export type ToasterProps = {
  /** Read out before each toast by screen readers, for example "Notification". */
  label: string;
  /** The name of the toasts area, for example "Notifications". F8 jumps there. */
  regionLabel: string;
};

/**
 * Draws the toasts from `toast()`. Placed once, in the root layout.
 *
 * Drawn only in the browser: on the server it renders nothing, so the page's
 * HTML carries none of Radix's inline styles, which the Content Security
 * Policy would refuse.
 */
export function Toaster({ label, regionLabel }: ToasterProps) {
  const dir = Direction.useDirection();
  const inBrowser = useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
  const toasts = useSyncExternalStore(subscribeToToasts, currentToasts, () => noToasts);
  if (!inBrowser) return null;
  return (
    <ToastProvider label={label} swipeDirection={swipeDirectionFor(dir)}>
      {toasts.map((item) => (
        <ToastCard key={item.id} item={item} />
      ))}
      <ToastViewport dir={dir} label={`${regionLabel} ({hotkey})`} />
    </ToastProvider>
  );
}

function ToastCard({ item }: { item: ToastItem }) {
  const tone = toneIcon[item.tone];
  return (
    <ToastPrimitive
      // A new key when the toast starts or finishes undoing, so Radix starts a
      // fresh timer: it keeps running the old one when only `duration` changes,
      // which could close the toast mid-undo (spec 006, AC-3.2).
      key={`${item.id}:${item.pending ? "pending" : item.action ? "action" : "done"}`}
      open={item.open}
      onOpenChange={(open) => {
        // Never closed (by timer or swipe) while it says it's undoing.
        if (open || item.pending) return;
        closeToast(item.id);
        // After the closing animation; Radix has already taken it off screen.
        setTimeout(() => removeToast(item.id), 1000);
      }}
      duration={toastDuration(item)}
      // Problems are announced straight away; other news waits its turn.
      type={item.tone === "danger" || item.tone === "warning" ? "foreground" : "background"}
      data-tone={item.tone}
    >
      {tone ? (
        <tone.icon
          aria-hidden="true"
          focusable="false"
          className={cn("size-5 shrink-0", tone.className)}
        />
      ) : null}
      {item.pending ? (
        <span
          data-testid="toast-pending"
          className="size-5 shrink-0 text-muted-foreground [&>svg]:size-5"
        >
          <Spinner />
        </span>
      ) : null}
      {/* A message that changes (Undo → "Undoing…" → "Undone") is read out again. */}
      <ToastDescription aria-live="polite" className="min-h-11 flex-1 content-center text-body">
        {item.message}
      </ToastDescription>
      {item.action ? (
        // Our own button, not Radix's ToastAction, which always closes the
        // toast: an action with a pending label keeps it open (spec 006, R10).
        <ButtonPrimitive variant="ghost" size="sm" onClick={() => pressToastAction(item.id)}>
          {item.action.label}
        </ButtonPrimitive>
      ) : null}
    </ToastPrimitive>
  );
}
