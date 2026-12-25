"use client";

/**
 * Written in the style of shadcn/ui's former toast (radix-nova) on Radix's
 * Toast, adapted to Homi's tokens (src/ui/tokens.css). Screens use `toast()`
 * from src/ui/components/Toast.tsx, never this file.
 *
 * Radix announces each toast to screen readers, pauses its timer while it's
 * hovered or focused, lets F8 jump to the toasts, closes the focused one on
 * Escape, and lets a finger swipe it away.
 */
import * as React from "react";
import { Toast as ToastPrimitive } from "radix-ui";

import { cn } from "@/ui/lib/utils";

const ToastProvider = ToastPrimitive.Provider;
const ToastDescription = ToastPrimitive.Description;
const ToastAction = ToastPrimitive.Action;

function ToastViewport({
  className,
  ...props
}: React.ComponentProps<typeof ToastPrimitive.Viewport>) {
  return (
    <ToastPrimitive.Viewport
      data-slot="toast-viewport"
      className={cn(
        "fixed inset-x-0 bottom-0 z-100 mx-auto flex w-full max-w-md list-none flex-col gap-2 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] outline-none",
        className,
      )}
      {...props}
    />
  );
}

function Toast({ className, ...props }: React.ComponentProps<typeof ToastPrimitive.Root>) {
  return (
    <ToastPrimitive.Root
      data-slot="toast"
      className={cn(
        "flex items-center gap-3 rounded-lg border border-border bg-card py-2 ps-4 pe-2 text-card-foreground shadow-lg look:rounded-xl look:border-transparent look:ps-5 look:dark:bg-muted",
        "motion-safe:data-[state=closed]:animate-toast-out motion-safe:data-[state=open]:animate-toast-in",
        // Follows the finger while it's swiped, springs back if let go early,
        // and leaves from where the swipe ended.
        "data-[swipe=move]:translate-x-(--radix-toast-swipe-move-x) data-[swipe=cancel]:translate-x-0 data-[swipe=cancel]:transition-[translate] data-[swipe=end]:translate-x-(--radix-toast-swipe-end-x)",
        className,
      )}
      {...props}
    />
  );
}

export { Toast, ToastAction, ToastDescription, ToastProvider, ToastViewport };
