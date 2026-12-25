import {
  useId,
  type ChangeEventHandler,
  type FocusEventHandler,
  type KeyboardEventHandler,
  type ReactNode,
} from "react";

import { cn } from "../lib/utils";
import { Input as InputPrimitive } from "../primitives/input";

export type InputProps = {
  /** Always shown above the field, and its name for screen readers. */
  label: string;
  /** Help under the field. */
  hint?: string;
  /** What's wrong; shown in red under the field and announced with it. */
  error?: string;
  type?: "text" | "email" | "password" | "tel" | "url" | "search" | "number" | "date" | "time";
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
  /**
   * "ltr" for an amount or another number: typed left to right whatever the
   * page's language, and still lined up with the page's start.
   */
  dir?: "ltr";
  /** Takes the keyboard focus when it appears, for example in a quick-add sheet. */
  autoFocus?: boolean;
  onChange?: ChangeEventHandler<HTMLInputElement>;
  onBlur?: FocusEventHandler<HTMLInputElement>;
  /** For example, Enter adding a guest instead of sending the form. */
  onKeyDown?: KeyboardEventHandler<HTMLInputElement>;
};

/**
 * On the look's own colour (HeroPanel, spec 012) red isn't readable: the field
 * gets a thicker outline and the message sits on a light chip.
 */
const errorOnHero = {
  field: "look:in-[.on-hero]:border-2 look:in-[.on-hero]:border-hero-foreground",
  text: "look:in-[.on-hero]:w-fit look:in-[.on-hero]:rounded-md look:in-[.on-hero]:bg-hero-foreground look:in-[.on-hero]:px-2 look:in-[.on-hero]:py-1",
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
  dir,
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
          error ? cn("border-danger", errorOnHero.field) : "border-input",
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
          dir={dir}
          // A left-to-right field in a right-to-left page: its own end is the page's start.
          className={dir === "ltr" ? "text-start rtl:text-end" : undefined}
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
        <p id={errorId} className={cn("text-start text-caption text-danger", errorOnHero.text)}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
