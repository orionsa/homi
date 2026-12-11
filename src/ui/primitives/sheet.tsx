"use client";

/**
 * Written in the style of shadcn/ui's sheet (radix-nova) on Radix's Dialog,
 * adapted to Homi's tokens (src/ui/tokens.css) and kept to the two sides Homi
 * uses: the bottom (BottomSheet) and the start edge (NavDrawer, spec 006).
 * Screens use those components in src/ui/components, never this file.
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

const sideClasses = {
  bottom:
    "inset-x-0 bottom-0 mx-auto max-h-[85dvh] w-full max-w-lg rounded-t-xl motion-safe:data-[state=closed]:animate-sheet-out motion-safe:data-[state=open]:animate-sheet-in",
  // The start edge: the right in Hebrew, the left in English. At most 85% of
  // the screen and 320 px wide, so the dimmed page can still be tapped.
  start:
    "inset-y-0 start-0 h-dvh w-[85vw] max-w-80 rounded-e-xl motion-safe:data-[state=closed]:animate-drawer-out motion-safe:data-[state=open]:animate-drawer-in",
} as const;

function SheetContent({
  className,
  children,
  side = "bottom",
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Content> & { side?: keyof typeof sideClasses }) {
  return (
    <SheetPrimitive.Portal>
      <SheetPrimitive.Overlay
        data-slot="sheet-overlay"
        className="fixed inset-0 z-50 bg-overlay motion-safe:data-[state=closed]:animate-overlay-out motion-safe:data-[state=open]:animate-overlay-in"
      />
      <SheetPrimitive.Content
        data-slot="sheet-content"
        data-side={side}
        className={cn(
          "fixed z-50 flex flex-col bg-card text-card-foreground shadow-lg outline-none",
          sideClasses[side],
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
