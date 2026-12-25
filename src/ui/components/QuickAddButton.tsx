"use client";

import Link from "next/link";
import { DropdownMenu } from "radix-ui";
import { useEffect, useState } from "react";

import { Plus } from "../icons";
import { cn } from "../lib/utils";

export type QuickAddKind = {
  id: string;
  /** The kind's name, for example "Expense" ("הוצאה"): the sidebar's text and a menu line. */
  label: string;
  /** What adding one is called, for example "Add expense" ("הוספת הוצאה"). */
  addLabel: string;
  /** Its quick-add screen. */
  href: string;
};

export type QuickAddButtonProps = {
  /** The kinds that can be added now. None: no button at all. */
  kinds: QuickAddKind[];
  /** The button's name when it offers a choice, for example "Add" ("הוספה"). */
  label: string;
  /**
   * "floating" (phones): a round button (56 px; 64 px in
   * the new look, in its bright colour) fixed at the bottom end corner,
   * shown under 1024 px. "labelled" (the sidebar): a full-width button with text.
   */
  variant: "floating" | "labelled";
};

const floatingClass =
  "fixed end-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 flex size-14 items-center justify-center rounded-full bg-accent text-accent-foreground shadow-lg lg:hidden look:size-16 look:bg-bright look:text-bright-foreground [&_svg]:size-6 look:[&_svg]:size-7";
const labelledClass =
  "flex min-h-12 w-full items-center justify-center gap-2 rounded-md bg-accent px-4 text-body font-bold text-accent-foreground hover:bg-accent/90 look:rounded-full look:bg-bright look:text-bright-foreground look:hover:bg-bright/90 [&_svg]:size-5";
const focusClass =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/**
 * Quick add, "+" (spec 006, AC-1.6, AC-2.1; contracts/navigation.md):
 * - no kinds: nothing;
 * - one kind: a link straight to its quick-add screen;
 * - several: a small menu listing them.
 * The floating one hides while a text field has focus, so it doesn't sit on
 * the field being typed in while the phone's keyboard is open.
 */
export function QuickAddButton({ kinds, label, variant }: QuickAddButtonProps) {
  const typing = useTextFieldFocused();
  if (kinds.length === 0) return null;
  const floating = variant === "floating";
  const className = cn(floating ? floatingClass : labelledClass, focusClass);
  if (floating && typing) return null;

  if (kinds.length === 1) {
    const kind = kinds[0]!;
    return (
      <Link
        href={kind.href}
        aria-label={kind.addLabel}
        title={floating ? kind.addLabel : undefined}
        data-testid={`quick-add-${variant}`}
        className={className}
      >
        <Plus aria-hidden="true" focusable="false" />
        {floating ? null : <span>{kind.label}</span>}
      </Link>
    );
  }

  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger
        aria-label={label}
        title={floating ? label : undefined}
        data-testid={`quick-add-${variant}`}
        className={className}
      >
        <Plus aria-hidden="true" focusable="false" />
        {floating ? null : <span>{label}</span>}
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          side={floating ? "top" : "bottom"}
          align={floating ? "end" : "start"}
          sideOffset={8}
          className="z-50 flex min-w-48 flex-col rounded-lg border border-border bg-card p-1 text-card-foreground shadow-lg look:rounded-xl look:border-transparent look:p-2"
        >
          {kinds.map((kind) => (
            <DropdownMenu.Item key={kind.id} asChild>
              <Link
                href={kind.href}
                className="flex min-h-11 items-center gap-3 rounded-md px-3 text-body outline-none data-highlighted:bg-muted"
              >
                <Plus aria-hidden="true" focusable="false" className="size-4" />
                {kind.label}
              </Link>
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

/** Text fields that bring up the keyboard: not checkboxes, radios or buttons. */
function isTextField(element: Element | null): boolean {
  if (!element) return false;
  if (element instanceof HTMLTextAreaElement) return true;
  if (element instanceof HTMLElement && element.isContentEditable) return true;
  if (!(element instanceof HTMLInputElement)) return false;
  return !["checkbox", "radio", "button", "submit", "reset", "file", "range", "color"].includes(
    element.type,
  );
}

/** Whether a text field has focus now (the phone's keyboard is likely open). */
function useTextFieldFocused(): boolean {
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    const check = () => setFocused(isTextField(document.activeElement));
    // Focus moves after focusout, so check once it has.
    const checkSoon = () => setTimeout(check, 0);
    document.addEventListener("focusin", check);
    document.addEventListener("focusout", checkSoon);
    return () => {
      document.removeEventListener("focusin", check);
      document.removeEventListener("focusout", checkSoon);
    };
  }, []);
  return focused;
}
