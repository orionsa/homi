"use client";

import { Check } from "lucide-react";
import { useId } from "react";

import { cn } from "../lib/utils";
import { palettes, type PaletteId } from "../palettes";

export type PalettePickerProps = {
  /** Shown above the palettes, and the group's name for screen readers. */
  legend: string;
  value: PaletteId;
  /** Called as soon as a palette is chosen, so the page can preview it (AC-1.3). */
  onChange: (palette: PaletteId) => void;
  /** Each palette's name, shown under its colour, for example "Rose". */
  paletteName: (palette: PaletteId) => string;
  /** For forms: the chosen palette's id is sent under this name. */
  name?: string;
  disabled?: boolean;
};

/**
 * The 6 house accent palettes as one choice (spec 002, T007). Each shows its
 * own accent colour, whatever the page's palette (the colours are set by
 * data-palette in src/ui/tokens.css), in light and dark.
 */
export function PalettePicker({
  legend,
  value,
  onChange,
  paletteName,
  name,
  disabled = false,
}: PalettePickerProps) {
  const groupName = useId();
  return (
    <fieldset
      disabled={disabled}
      className={cn("flex w-full flex-col gap-2", disabled && "opacity-50")}
    >
      <legend className="mb-2 text-start text-label font-medium text-foreground">{legend}</legend>
      <div className="grid grid-cols-3 gap-2">
        {palettes.map((palette) => {
          const chosen = value === palette;
          return (
            <label
              key={palette}
              className="flex min-h-11 min-w-11 cursor-pointer flex-col items-center gap-1 py-1"
            >
              <input
                type="radio"
                name={name ?? groupName}
                value={palette}
                checked={chosen}
                onChange={() => onChange(palette)}
                className="peer sr-only"
              />
              <span
                aria-hidden="true"
                data-palette={palette}
                className={cn(
                  "flex size-9 items-center justify-center rounded-full bg-accent text-accent-foreground peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring",
                  chosen &&
                    "ring-2 ring-foreground ring-offset-2 ring-offset-background look:ring-offset-card",
                )}
              >
                {chosen ? <Check focusable="false" strokeWidth={3} className="size-4" /> : null}
              </span>
              <span className="text-caption text-foreground">{paletteName(palette)}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
