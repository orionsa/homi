"use client";

import { Check } from "lucide-react";
import { useId } from "react";

import { cn } from "../lib/utils";
import { categoryColorBackground, type CategoryColor } from "../category-colors";
import { memberColors, type MemberColor } from "../member-colors";

export type ColorPickerProps<Color extends CategoryColor = MemberColor> = {
  /** Shown above the colours, and the group's name for screen readers. */
  legend: string;
  value: Color;
  onChange: (color: Color) => void;
  /** Each colour's name for screen readers, for example "Colour 3". */
  colorName: (color: Color) => string;
  /**
   * Which colours to offer: the 12 member colours (people), or the 24
   * category colours (decision #91). Defaults to the member colours.
   */
  colors?: readonly Color[];
  /**
   * Colours something else already has (another category): shown crossed
   * out and not choosable, with `takenName` read out for them.
   */
  taken?: readonly Color[];
  takenName?: (color: Color) => string;
  /** For forms: the chosen colour's number is sent under this name. */
  name?: string;
  disabled?: boolean;
};

/**
 * The colours as one choice (spec 002, T007): the 12 member colours, or the
 * 24 category colours with the ones other categories use unavailable
 * (decision #91). Native radio buttons,
 * so arrow keys move between colours and forms send the choice. Each colour is
 * a 44 × 44 tap area around a smaller dot; the chosen one shows a tick.
 */
export function ColorPicker<Color extends CategoryColor = MemberColor>({
  legend,
  value,
  onChange,
  colorName,
  colors = memberColors as unknown as readonly Color[],
  taken = [],
  takenName,
  name,
  disabled = false,
}: ColorPickerProps<Color>) {
  const groupName = useId();
  return (
    <fieldset
      disabled={disabled}
      className={cn("flex w-full flex-col gap-2", disabled && "opacity-50")}
    >
      <legend className="mb-2 text-start text-label font-medium text-foreground">{legend}</legend>
      <div className="grid grid-cols-6 justify-items-center gap-1">
        {colors.map((color) => {
          const chosen = value === color;
          const unavailable = !chosen && taken.includes(color);
          return (
            <label
              key={color}
              className={cn(
                "flex size-11 items-center justify-center",
                unavailable ? "cursor-not-allowed opacity-30" : "cursor-pointer",
              )}
            >
              <input
                type="radio"
                name={name ?? groupName}
                value={color}
                checked={chosen}
                disabled={unavailable}
                onChange={() => onChange(color)}
                aria-label={unavailable && takenName ? takenName(color) : colorName(color)}
                className="peer sr-only"
              />
              <span
                aria-hidden="true"
                className={cn(
                  "flex size-9 items-center justify-center rounded-full text-member-foreground peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring",
                  categoryColorBackground[color],
                  chosen &&
                    "ring-2 ring-foreground ring-offset-2 ring-offset-background look:ring-offset-card",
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
