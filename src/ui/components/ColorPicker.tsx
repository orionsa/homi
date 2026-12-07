"use client";

import { Check } from "lucide-react";
import { useId } from "react";

import { cn } from "../lib/utils";
import { memberColorBackground, memberColors, type MemberColor } from "../member-colors";

export type ColorPickerProps = {
  /** Shown above the colours, and the group's name for screen readers. */
  legend: string;
  value: MemberColor;
  onChange: (color: MemberColor) => void;
  /** Each colour's name for screen readers, for example "Colour 3". */
  colorName: (color: MemberColor) => string;
  /** For forms: the chosen colour's number is sent under this name. */
  name?: string;
  disabled?: boolean;
};

/**
 * The 12 member colours as one choice (spec 002, T007). Native radio buttons,
 * so arrow keys move between colours and forms send the choice. Each colour is
 * a 44 × 44 tap area around a smaller dot; the chosen one shows a tick.
 */
export function ColorPicker({
  legend,
  value,
  onChange,
  colorName,
  name,
  disabled = false,
}: ColorPickerProps) {
  const groupName = useId();
  return (
    <fieldset
      disabled={disabled}
      className={cn("flex w-full flex-col gap-2", disabled && "opacity-50")}
    >
      <legend className="mb-2 text-start text-label font-medium text-foreground">{legend}</legend>
      <div className="grid grid-cols-6 justify-items-center gap-1">
        {memberColors.map((color) => {
          const chosen = value === color;
          return (
            <label key={color} className="flex size-11 cursor-pointer items-center justify-center">
              <input
                type="radio"
                name={name ?? groupName}
                value={color}
                checked={chosen}
                onChange={() => onChange(color)}
                aria-label={colorName(color)}
                className="peer sr-only"
              />
              <span
                aria-hidden="true"
                className={cn(
                  "flex size-9 items-center justify-center rounded-full text-member-foreground peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring",
                  memberColorBackground[color],
                  chosen && "ring-2 ring-foreground ring-offset-2 ring-offset-background",
                )}
              >
                {chosen ? <Check focusable="false" strokeWidth={3} className="size-4" /> : null}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
