import { useId, type ChangeEventHandler } from "react";

import { cn } from "../lib/utils";

export type TextAreaProps = {
  /** Always shown above the field, and its name for screen readers. */
  label: string;
  /** Help under the field. */
  hint?: string;
  /** What's wrong; shown in red under the field and announced with it. */
  error?: string;
  name?: string;
  value?: string;
  defaultValue?: string;
  maxLength?: number;
  /** How many lines tall it starts (it grows as the person types, where the browser can). */
  rows?: number;
  disabled?: boolean;
  id?: string;
  onChange?: ChangeEventHandler<HTMLTextAreaElement>;
};

/**
 * A labelled field for text of several lines, such as a task's description
 * (contracts/ui-components.md, `TextArea`). It looks like Input. What's
 * typed keeps its own direction (`dir="auto"`), so a Hebrew note in an
 * English screen reads right to left.
 */
export function TextArea({
  label,
  hint,
  error,
  rows = 3,
  disabled = false,
  id: givenId,
  ...rest
}: TextAreaProps) {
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
      <textarea
        {...rest}
        id={id}
        rows={rows}
        dir="auto"
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        className={cn(
          "field-sizing-content min-h-24 w-full rounded-lg border bg-card px-3 py-2.5 text-start text-body text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
          error ? "border-danger" : "border-input",
          disabled && "opacity-50",
        )}
      />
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
