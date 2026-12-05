"use client";

/**
 * Written in the style of shadcn/ui's alert dialog (radix-nova) on Radix's
 * AlertDialog, adapted to Homi's tokens (src/ui/tokens.css). Screens use the
 * Dialog component in src/ui/components, never this file.
 *
 * Radix keeps keyboard focus inside while it's open, starts on Cancel (the
 * safe choice), closes on Escape (but not on a tap outside: a confirmation
 * needs an answer), and puts focus back where it was when it closes.
 */
import * as React from "react";
import { AlertDialog as AlertDialogPrimitive } from "radix-ui";

import { cn } from "@/ui/lib/utils";

const AlertDialog = AlertDialogPrimitive.Root;
const AlertDialogTitle = AlertDialogPrimitive.Title;
const AlertDialogDescription = AlertDialogPrimitive.Description;
const AlertDialogAction = AlertDialogPrimitive.Action;
const AlertDialogCancel = AlertDialogPrimitive.Cancel;

function AlertDialogContent({
  className,
  children,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Content>) {
  return (
    <AlertDialogPrimitive.Portal>
      <AlertDialogPrimitive.Overlay
        data-slot="alert-dialog-overlay"
        className="fixed inset-0 z-50 bg-overlay motion-safe:data-[state=closed]:animate-overlay-out motion-safe:data-[state=open]:animate-overlay-in"
      />
      {/* inset-0 with m-auto and h-fit centres it without a sideways shift,
          so it sits in the middle in both reading directions. */}
      <AlertDialogPrimitive.Content
        data-slot="alert-dialog-content"
        className={cn(
          "fixed inset-0 z-50 m-auto flex h-fit max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-sm flex-col gap-6 overflow-y-auto rounded-xl bg-card p-6 text-card-foreground shadow-lg outline-none motion-safe:data-[state=closed]:animate-dialog-out motion-safe:data-[state=open]:animate-dialog-in",
          className,
        )}
        {...props}
      >
        {children}
      </AlertDialogPrimitive.Content>
    </AlertDialogPrimitive.Portal>
  );
}

export {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
};
