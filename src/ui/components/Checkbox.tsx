"use client";

import { Check } from "lucide-react";
import { useId } from "react";

import { cn } from "../lib/utils";
import { Checkbox as CheckboxPrimitive, CheckboxIndicator } from "../primitives/checkbox";
import { UserText } from "./UserText";

export type CheckboxSize = "md" | "lg";

export type CheckboxProps = {
  checked: boolean;
  onCheckedChange?: (checked: boolean) => void;
  /** Always shown next to the box, and its name for screen readers. Tapping it toggles the box. */
  label: string;
  /** `lg` is for shopping mode: a bigger box and text, easy to tap while walking. */
  size?: CheckboxSize;
  disabled?: boolean;
  /** For forms: sent as "on" when checked. */
  name?: string;
  id?: string;
  /** The label is text a person typed (an item's name): it keeps its own direction and wraps long words. */
  userText?: boolean;
  /** The id of more text about the box, read after its name (for example an item's quantity and marks). */
  describedBy?: string;
};

// The tap area is the whole 44 × 44 (md) or 56 × 56 (lg) button; the box
// drawn inside it is smaller.
// The negative start margin lines the drawn box up with the text above it.
const sizeClass: Record<CheckboxSize, { button: string; box: string; tick: string; text: string }> =
  {
    md: { button: "-ms-3 size-11", box: "size-5 rounded-sm", tick: "size-3.5", text: "text-body" },
    lg: {
      button: "-ms-3.5 size-14",
      box: "size-7 rounded-md",
      tick: "size-5",
      text: "text-subtitle",
    },
  };

/** A labelled tick box (contracts/ui-components.md). Checked boxes use the house accent colour. */
export function Checkbox({
  checked,
  onCheckedChange,
  label,
  size = "md",
  disabled = false,
  name,
  id: givenId,
  userText = false,
  describedBy,
}: CheckboxProps) {
  const generatedId = useId();
  const id = givenId ?? generatedId;
  const classes = sizeClass[size];
  return (
    // `relative` keeps Radix's hidden form input inside this row.
    <div className={cn("relative flex items-center", disabled && "opacity-50")}>
      <CheckboxPrimitive
        id={id}
        name={name}
        checked={checked}
        onCheckedChange={(state) => onCheckedChange?.(state === true)}
        disabled={disabled}
        aria-describedby={describedBy}
        className={cn("flex shrink-0 items-center justify-center", classes.button)}
      >
        <span
          className={cn(
            "flex items-center justify-center border-2 group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-ring",
            checked
              ? "border-accent bg-accent text-accent-foreground"
              : "border-input bg-card text-transparent",
            classes.box,
          )}
        >
          <CheckboxIndicator forceMount>
            <Check aria-hidden="true" focusable="false" strokeWidth={3} className={classes.tick} />
          </CheckboxIndicator>
        </span>
      </CheckboxPrimitive>
      <label
        htmlFor={id}
        className={cn(
          "flex min-h-11 flex-1 items-center text-start text-foreground",
          disabled ? "cursor-not-allowed" : "cursor-pointer",
          userText && "min-w-0 break-words",
          classes.text,
        )}
      >
        {userText ? <UserText>{label}</UserText> : label}
      </label>
    </div>
  );
}
