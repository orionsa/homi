"use client";

import { Direction } from "radix-ui";
import {
  useCallback,
  useEffect,
  useRef,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";

import { X } from "../icons";
import { swipeCloses, swipeOffset, swipeTransform } from "../nav-drawer-swipe";
import { Sheet, SheetContent, SheetTitle } from "../primitives/sheet";
import { shareStyleNonce } from "../style-nonce";
import { IconButton } from "./IconButton";
import { NavChoiceContext, type NavChoiceHandler } from "./NavList";

export type NavDrawerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Its name for screen readers, for example "Menu". */
  title: string;
  /** The close button's name, for example "Close". */
  closeLabel: string;
  /** Usually a NavList. */
  children: ReactNode;
};

/** A drag shorter than this (in pixels) is a tap, not a swipe. */
const DRAG_START = 10;

/**
 * The navigation drawer on phones (spec 006, AC-1.2, AC-1.4, AC-1.5; research
 * R3): a panel from the start edge (the right in Hebrew, the left in English),
 * at most 85% of the screen and 320 px wide, over a dimmed screen.
 *
 * From Radix's dialog: focus stays inside while it's open; Escape, a tap
 * outside or the close button closes it; the rest of the page is hidden from
 * screen readers. Our own additions:
 * - focus starts on the current item, and returns to whatever opened it;
 * - a swipe towards its edge of more than a third of its width closes it
 *   (less springs back);
 * - the phone's back gesture closes it: opening adds one history entry,
 *   which closing it any other way takes away again;
 * - with reduced motion on, it appears without sliding.
 */
export function NavDrawer({ open, onOpenChange, title, closeLabel, children }: NavDrawerProps) {
  const dir = Direction.useDirection();
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  // Set when the history entry is already gone (back gesture) or replaced
  // (an item was chosen), so closing mustn't go back in history again.
  const historyHandled = useRef(false);
  const drag = useRef<{ x: number; y: number; offset: number; active: boolean } | null>(null);
  const justSwiped = useRef(false);
  // True while the drawer's own `history.back()` (after closing without the
  // back gesture) is on its way, so its popstate doesn't close a drawer
  // opened again in the meantime.
  const ownBack = useRef(false);
  const onOpenChangeRef = useRef(onOpenChange);
  useEffect(() => {
    onOpenChangeRef.current = onOpenChange;
  });
  if (open) shareStyleNonce();

  // The back gesture (research R3). Next.js keeps its own state in each
  // history entry, so the drawer's entry copies it.
  useEffect(() => {
    if (!open) return;
    historyHandled.current = false;
    window.history.pushState({ ...window.history.state, homiDrawer: true }, "");
    const onPopState = () => {
      if (ownBack.current) return;
      historyHandled.current = true;
      onOpenChangeRef.current(false);
    };
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("popstate", onPopState);
      const state = window.history.state as { homiDrawer?: boolean } | null;
      if (!historyHandled.current && state?.homiDrawer) {
        ownBack.current = true;
        window.addEventListener(
          "popstate",
          () =>
            setTimeout(() => {
              ownBack.current = false;
            }, 0),
          { once: true },
        );
        window.history.back();
      }
    };
  }, [open]);

  const onChoice = useCallback<NavChoiceHandler>(({ stay }) => {
    // A chosen screen replaces the drawer's history entry (NavList).
    if (!stay) historyHandled.current = true;
    onOpenChangeRef.current(false);
  }, []);

  function width() {
    return panel.current?.offsetWidth ?? 0;
  }

  function moveTo(offset: number, animate: boolean) {
    const element = panel.current;
    if (!element) return;
    element.style.transition = animate ? "transform 150ms ease-out" : "none";
    element.style.transform = swipeTransform(offset, dir === "rtl" ? "rtl" : "ltr");
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    justSwiped.current = false;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    drag.current = { x: event.clientX, y: event.clientY, offset: 0, active: false };
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const current = drag.current;
    if (!current) return;
    const dx = event.clientX - current.x;
    const dy = event.clientY - current.y;
    if (!current.active) {
      // Only a mostly sideways drag is a swipe; up and down scrolls the list.
      if (Math.abs(dx) < DRAG_START || Math.abs(dx) < Math.abs(dy)) return;
      current.active = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    current.offset = swipeOffset(dx, dir === "rtl" ? "rtl" : "ltr", width());
    moveTo(current.offset, false);
  }

  function onPointerEnd() {
    const current = drag.current;
    drag.current = null;
    if (!current?.active) return;
    // Only the click that may follow this pointer-up is ignored: a touch
    // swipe that springs back sends none, and a later click must still work.
    justSwiped.current = true;
    setTimeout(() => {
      justSwiped.current = false;
    }, 0);
    if (swipeCloses(current.offset, width())) {
      onOpenChange(false);
    } else {
      moveTo(0, true);
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        ref={panel}
        side="start"
        dir={dir}
        aria-describedby={undefined}
        data-testid="nav-drawer"
        className="touch-pan-y look:bg-hero on-hero"
        onOpenAutoFocus={(event) => {
          opener.current =
            document.activeElement instanceof HTMLElement ? document.activeElement : null;
          // Focus starts on the current item (AC-1.5), else the first link.
          const start =
            panel.current?.querySelector<HTMLElement>('[aria-current="page"]') ??
            panel.current?.querySelector<HTMLElement>("a[href]");
          if (start) {
            event.preventDefault();
            start.focus();
          }
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          opener.current?.focus();
          opener.current = null;
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        // A swipe that starts on a link moves the drawer. Otherwise the browser
        // would drag the link itself, and the drawer would lose the swipe.
        onDragStart={(event) => event.preventDefault()}
        onClickCapture={(event) => {
          // The click that ends a swipe doesn't also press a link.
          if (justSwiped.current) {
            justSwiped.current = false;
            event.preventDefault();
            event.stopPropagation();
          }
        }}
      >
        <div className="flex items-center justify-end pt-2 pe-2">
          <SheetTitle className="sr-only">{title}</SheetTitle>
          <IconButton icon={X} label={closeLabel} onClick={() => onOpenChange(false)} />
        </div>
        <div className="flex-1 overflow-y-auto pb-[max(1rem,env(safe-area-inset-bottom))]">
          <NavChoiceContext.Provider value={onChoice}>{children}</NavChoiceContext.Provider>
        </div>
      </SheetContent>
    </Sheet>
  );
}
