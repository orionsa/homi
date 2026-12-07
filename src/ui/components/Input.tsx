import { useId, type ChangeEventHandler, type FocusEventHandler, type ReactNode } from "react";

import { cn } from "../lib/utils";
import { Input as InputPrimitive } from "../primitives/input";

export type InputProps = {
  /** Always shown above the field, and its name for screen readers. */
  label: string;
  /** Help under the field. */
  hint?: string;
  /** What's wrong; shown in red under the field and announced with it. */
  error?: string;
  type?: "text" | "email" | "password" | "tel" | "url" | "search" | "number" | "date";
  disabled?: boolean;
  /** Something inside the box at the start of the line, such as "₪". */
  startAdornment?: ReactNode;
  /** Something inside the box at the end of the line, such as a unit or a button. */
  endAdornment?: ReactNode;
  name?: string;
  value?: string;
  defaultValue?: string;
  placeholder?: string;
  required?: boolean;
  autoComplete?: string;
  inputMode?: "text" | "email" | "tel" | "url" | "search" | "numeric" | "decimal";
  maxLength?: number;
  /** For a date field: the latest date allowed, as YYYY-MM-DD. */
  max?: string;
  id?: string;
  onChange?: ChangeEventHandler<HTMLInputElement>;
  onBlur?: FocusEventHandler<HTMLInputElement>;
};

/** A labelled text field with optional hint and error (contracts/ui-components.md). */
export function Input({
  label,
  hint,
  error,
  type = "text",
  disabled = false,
  startAdornment,
  endAdornment,
  id: givenId,
  ...rest
}: InputProps) {
  const generatedId = useId();
  const id = givenId ?? generatedId;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ");
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-start text-label font-medium text-foreground">
        {label}
      </label>
      <div
        className={cn(
          "flex min-h-12 items-center gap-2 rounded-lg border bg-card px-3 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring",
          error ? "border-danger" : "border-input",
          disabled && "opacity-50",
        )}
      >
        {startAdornment ? (
          <span className="shrink-0 text-muted-foreground">{startAdornment}</span>
        ) : null}
        <InputPrimitive
          {...rest}
          id={id}
          type={type}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
        />
        {endAdornment ? (
          <span className="shrink-0 text-muted-foreground">{endAdornment}</span>
        ) : null}
      </div>
      {hint ? (
        <p id={hintId} className="text-start text-caption text-muted-foreground">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="text-start text-caption text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
