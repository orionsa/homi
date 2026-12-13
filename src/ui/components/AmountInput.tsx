"use client";

import { useState, type ChangeEvent } from "react";

import { amountForTyping, parseShekels, type AmountError, type ParsedAmount } from "@/lib/money";

import { Input } from "./Input";

export type AmountInputProps = {
  /** Always shown above the field, and its name for screen readers. */
  label: string;
  hint?: string;
  /** The message for each reason `parseShekels` refuses an amount ("amountErrors" in messages/*.json). */
  errorMessage: (error: AmountError) => string;
  /**
   * An error from elsewhere, such as the server; shown instead of the field's
   * own check until the caller clears it (for example in `onValueChange`).
   */
  error?: string;
  /** For forms: the amount is sent as typed, under this name, and read again on the server. */
  name?: string;
  /** The amount to start with, in agorot, for editing. */
  defaultValue?: number;
  /** Called on every change with the amount in agorot, or null while it isn't a valid amount. */
  onValueChange?: (agorot: number | null) => void;
  /** An empty field is an error too ("Enter an amount"). */
  required?: boolean;
  /** 0 is an amount too (a receipt with nothing in one part, spec 005 AC-2.4); otherwise it's refused. */
  allowZero?: boolean;
  /** Show the field's own error now, as if it had been left (a form's submit). */
  showError?: boolean;
  /** Takes the keyboard focus when it appears, for example when a quick-add sheet opens. */
  autoFocus?: boolean;
  disabled?: boolean;
  id?: string;
};

/**
 * An amount in shekels (spec 003, research R15). The phone shows its number
 * keypad with a decimal point; "₪" sits at the start of the line; the amount
 * is typed left to right in both languages. What's typed is read by
 * `parseShekels`, never as a fraction. A refused amount says why under the
 * field once the person leaves it, and the message goes away as soon as it's
 * fixed.
 */
export function AmountInput({
  label,
  hint,
  errorMessage,
  error,
  name,
  defaultValue,
  onValueChange,
  required = false,
  allowZero = false,
  showError = false,
  autoFocus = false,
  disabled = false,
  id,
}: AmountInputProps) {
  const [text, setText] = useState(() =>
    defaultValue === undefined ? "" : amountForTyping(defaultValue),
  );
  const [left, setLeft] = useState(false);

  const parsed = read(text, allowZero);
  const ownError =
    (left || showError) && !parsed.ok && (required || parsed.error !== "empty")
      ? errorMessage(parsed.error)
      : undefined;

  function change(event: ChangeEvent<HTMLInputElement>) {
    const typed = event.target.value;
    setText(typed);
    const result = read(typed, allowZero);
    onValueChange?.(result.ok ? result.agorot : null);
  }

  return (
    <Input
      label={label}
      hint={hint}
      error={error ?? ownError}
      startAdornment="₪"
      inputMode="decimal"
      dir="ltr"
      autoComplete="off"
      name={name}
      value={text}
      onChange={change}
      onBlur={() => setLeft(true)}
      required={required}
      autoFocus={autoFocus}
      disabled={disabled}
      id={id}
    />
  );
}

/** `parseShekels`, with 0 accepted when the field allows it. Exported for its tests. */
export function read(typed: string, allowZero: boolean): ParsedAmount {
  const parsed = parseShekels(typed);
  return allowZero && !parsed.ok && parsed.error === "zero" ? { ok: true, agorot: 0 } : parsed;
}
