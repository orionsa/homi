"use client";

/**
 * Written in the style of shadcn/ui's sheet (radix-nova) on Radix's Dialog,
 * adapted to Homi's tokens (src/ui/tokens.css) and kept to the one side Homi
 * uses: the bottom. Screens use the BottomSheet component in
 * src/ui/components, never this file.
 *
 * Radix keeps keyboard focus inside while it's open, closes it on Escape or
 * a tap outside, hides the rest of the page from screen readers, and puts
 * focus back where it was when it closes.
 */
import * as React from "react";
import { Dialog as SheetPrimitive } from "radix-ui";

import { cn } from "@/ui/lib/utils";

const Sheet = SheetPrimitive.Root;
const SheetTitle = SheetPrimitive.Title;

function SheetContent({
  className,
  children,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Content>) {
  return (
    <SheetPrimitive.Portal>
      <SheetPrimitive.Overlay
        data-slot="sheet-overlay"
        className="fixed inset-0 z-50 bg-overlay motion-safe:data-[state=closed]:animate-overlay-out motion-safe:data-[state=open]:animate-overlay-in"
      />
      <SheetPrimitive.Content
        data-slot="sheet-content"
        className={cn(
          "fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[85dvh] w-full max-w-lg flex-col rounded-t-xl bg-card text-card-foreground shadow-lg outline-none motion-safe:data-[state=closed]:animate-sheet-out motion-safe:data-[state=open]:animate-sheet-in",
          className,
        )}
        {...props}
      >
        {children}
      </SheetPrimitive.Content>
    </SheetPrimitive.Portal>
  );
}

export { Sheet, SheetContent, SheetTitle };
