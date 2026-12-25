"use client";

import { Check } from "lucide-react";
import { useId } from "react";

import { cn } from "../lib/utils";
import { looks, type LookId } from "../looks";

export type LookPickerProps = {
  /** Shown above the looks, and the group's name for screen readers. */
  legend: string;
  value: LookId;
  /** Called as soon as a look is chosen, so the page can preview it (spec 012, AC-2.2). */
  onChange: (look: LookId) => void;
  /** Each look's name, shown under its drawing, for example "Ocean". */
  lookName: (look: LookId) => string;
  /** For forms: the chosen look's id is sent under this name. */
  name?: string;
  disabled?: boolean;
};

/**
 * The two looks a house can choose from, as one choice (spec 012, T013). Each
 * is a small drawing of a page in its own colours, whatever the page's look
 * (the colours are set by data-look in src/ui/tokens.css), in light and dark.
 */
export function LookPicker({
  legend,
  value,
  onChange,
  lookName,
  name,
  disabled = false,
}: LookPickerProps) {
  const groupName = useId();
  return (
    <fieldset
      disabled={disabled}
      className={cn("flex w-full flex-col gap-2", disabled && "opacity-50")}
    >
      <legend className="mb-2 text-start text-label font-medium text-foreground">{legend}</legend>
      <div className="grid grid-cols-2 gap-3">
        {looks.map((look) => {
          const chosen = value === look;
          return (
            <label
              key={look}
              className="flex min-h-11 min-w-11 cursor-pointer flex-col items-center gap-1"
            >
              <input
                type="radio"
                name={name ?? groupName}
                value={look}
                checked={chosen}
                onChange={() => onChange(look)}
                className="peer sr-only"
              />
              {/* A page with its summary card, "+" and a white card. The chosen one has a check on its "+". */}
              <span
                aria-hidden="true"
                data-look={look}
                className={cn(
                  "flex w-full flex-col gap-2 rounded-lg border-2 bg-background p-2 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring",
                  chosen ? "border-foreground" : "border-border",
                )}
              >
                <span className="flex h-12 items-center justify-end rounded-md bg-hero px-2">
                  <span className="flex size-7 items-center justify-center rounded-full bg-bright text-bright-foreground">
                    {chosen ? <Check focusable="false" strokeWidth={3} className="size-4" /> : null}
                  </span>
                </span>
                <span className="h-5 rounded-sm bg-card" />
              </span>
              <span className="text-caption text-foreground">{lookName(look)}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
