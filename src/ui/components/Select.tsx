import { useId, type ChangeEventHandler } from "react";

import { cn } from "../lib/utils";

export type SelectOption = {
  value: string;
  /** The choice's text, already translated, or a name as typed. */
  label: string;
};

export type SelectProps = {
  /** Always shown above the field, and its name for screen readers. */
  label: string;
  /** Help under the field. */
  hint?: string;
  /** What's wrong; shown in red under the field and announced with it. */
  error?: string;
  /** The choices, in order. An empty value ("") stands for "none". */
  options: readonly SelectOption[];
  /** For forms: the chosen value is sent under this name. */
  name?: string;
  value?: string;
  defaultValue?: string;
  disabled?: boolean;
  id?: string;
  onChange?: ChangeEventHandler<HTMLSelectElement>;
};

/**
 * A labelled choice from a list (spec 003: who paid, the payment method).
 * The phone's own picker opens, so it works with one hand and with screen
 * readers; it looks like Input, with the same tap height.
 */
export function Select({
  label,
  hint,
  error,
  options,
  disabled = false,
  id: givenId,
  ...rest
}: SelectProps) {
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
      <select
        {...rest}
        id={id}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        className={cn(
          "min-h-12 w-full rounded-lg border bg-card px-3 text-start text-body text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
          error ? "border-danger" : "border-input",
          disabled && "opacity-50",
        )}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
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
