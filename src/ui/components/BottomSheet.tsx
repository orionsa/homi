"use client";

import { X } from "lucide-react";
import { Direction } from "radix-ui";
import type { ReactNode } from "react";

import { Sheet, SheetContent, SheetTitle } from "../primitives/sheet";
import { useReturnFocus } from "../return-focus";
import { shareStyleNonce } from "../style-nonce";
import { IconButton } from "./IconButton";

export type BottomSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Shown at the top; also the sheet's name for screen readers. */
  title: string;
  /** The close button's name for screen readers, for example "Close". */
  closeLabel: string;
  children: ReactNode;
};

/**
 * A panel that rises from the bottom of the screen, for quick add and
 * pickers (contracts/ui-components.md). Keyboard focus stays inside while
 * it's open; Escape, a tap outside or the close button closes it, and focus
 * goes back to what opened it. It gets the page's reading direction, so its
 * title sits at the start and the close button at the end.
 */
export function BottomSheet({ open, onOpenChange, title, closeLabel, children }: BottomSheetProps) {
  const dir = Direction.useDirection();
  const returnFocus = useReturnFocus();
  if (open) shareStyleNonce();
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        dir={dir}
        {...returnFocus}
        onEscapeKeyDown={keepOpenForSuggestions}
        aria-describedby={undefined}
      >
        <div className="flex items-center gap-2 pt-2 ps-4 pe-2">
          <SheetTitle className="flex-1 text-subtitle font-bold text-foreground">
            {title}
          </SheetTitle>
          <IconButton icon={X} label={closeLabel} onClick={() => onOpenChange(false)} />
        </div>
        <div className="overflow-y-auto px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {children}
        </div>
      </SheetContent>
    </Sheet>
  );
}

/**
 * Escape while a field's suggestions are open (Combobox) closes only the
 * suggestions. Radix hears Escape before the field does, so the sheet checks.
 */
function keepOpenForSuggestions(event: KeyboardEvent) {
  const focused = document.activeElement;
  if (
    focused?.getAttribute("role") === "combobox" &&
    focused.getAttribute("aria-expanded") === "true"
  ) {
    event.preventDefault();
  }
}
