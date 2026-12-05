"use client";

import { Direction } from "radix-ui";

import { Button as ButtonPrimitive } from "../primitives/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from "../primitives/alert-dialog";
import { useReturnFocus } from "../return-focus";
import { shareStyleNonce } from "../style-nonce";

export type DialogTone = "default" | "danger";

export type DialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The question, for example "Delete this task?". Also the dialog's name for screen readers. */
  title: string;
  /** What will happen, in one or two sentences. */
  description?: string;
  confirmLabel: string;
  cancelLabel: string;
  /** `danger` for actions that remove something: the confirm button turns red. */
  tone?: DialogTone;
  /** Runs when the confirm button is pressed; the dialog then closes. */
  onConfirm: () => void;
};

/**
 * A confirmation in the middle of the screen (contracts/ui-components.md).
 * Keyboard focus starts on Cancel and stays inside; Escape or Cancel closes
 * it without doing anything, and focus goes back to what opened it.
 */
export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel,
  tone = "default",
  onConfirm,
}: DialogProps) {
  const dir = Direction.useDirection();
  const returnFocus = useReturnFocus();
  if (open) shareStyleNonce();
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent
        dir={dir}
        {...returnFocus}
        {...(description ? {} : { "aria-describedby": undefined })}
      >
        <div className="flex flex-col gap-2">
          <AlertDialogTitle className="text-subtitle font-bold text-foreground">
            {title}
          </AlertDialogTitle>
          {description ? (
            <AlertDialogDescription className="text-body text-muted-foreground">
              {description}
            </AlertDialogDescription>
          ) : null}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <AlertDialogCancel asChild>
            <ButtonPrimitive variant="secondary">{cancelLabel}</ButtonPrimitive>
          </AlertDialogCancel>
          <AlertDialogAction asChild>
            <ButtonPrimitive
              variant={tone === "danger" ? "destructive" : "default"}
              onClick={onConfirm}
            >
              {confirmLabel}
            </ButtonPrimitive>
          </AlertDialogAction>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}
