"use client";

import { useRef } from "react";

/**
 * Puts keyboard focus back on whatever was focused when a bottom sheet or
 * dialog opened (usually the button that opened it), once it closes
 * (AC-3.6). Radix does this only for its own trigger buttons; Homi's
 * overlays are opened from outside, so without this focus would fall to the
 * top of the page.
 */
export function useReturnFocus() {
  const opener = useRef<HTMLElement | null>(null);
  return {
    // Runs as the overlay opens, before focus moves into it.
    onOpenAutoFocus: () => {
      opener.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
    },
    onCloseAutoFocus: (event: Event) => {
      event.preventDefault();
      opener.current?.focus();
      opener.current = null;
    },
  };
}
