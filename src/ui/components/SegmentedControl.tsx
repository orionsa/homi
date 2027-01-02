"use client";

import { useId } from "react";

import { cn } from "../lib/utils";

export type SegmentedOption<T extends string> = {
  value: T;
  /** The choice's text, and its name for screen readers. */
  label: string;
};

export type SegmentedControlProps<T extends string> = {
  /** Shown above the choices, and the group's name for screen readers. */
  legend: string;
  /** Two or three choices, side by side. */
  options: readonly SegmentedOption<T>[];
  /** Null when nothing is chosen yet, for a question that has to be answered. */
  value: T | null;
  onChange: (value: T) => void;
  /** For forms: the chosen value is sent under this name. */
  name?: string;
  disabled?: boolean;
};

/**
 * Two or three choices side by side, one of them chosen (spec 003, research
 * R15): must or nice-to-have; "just this one" or "from now on". Native radio
 * buttons, so arrow keys move between them and forms send the choice; each
 * choice is a tap area at least 44 px tall, and the chosen one is filled with
 * the house accent.
 */
export function SegmentedControl<T extends string>({
  legend,
  options,
  value,
  onChange,
  name,
  disabled = false,
}: SegmentedControlProps<T>) {
  const groupName = useId();
  return (
    <fieldset
      disabled={disabled}
      className={cn("flex w-full flex-col gap-2", disabled && "opacity-50")}
    >
      <legend className="mb-2 text-start text-label font-medium text-foreground">{legend}</legend>
      <div className="flex w-full gap-1 rounded-lg bg-muted p-1 look:rounded-xl">
        {options.map((option) => {
          const chosen = option.value === value;
          return (
            <label key={option.value} className="flex min-h-11 min-w-11 flex-1 cursor-pointer">
              <input
                type="radio"
                name={name ?? groupName}
                value={option.value}
                checked={chosen}
                onChange={() => onChange(option.value)}
                className="peer sr-only"
              />
              <span
                className={cn(
                  "flex flex-1 items-center justify-center rounded-md px-3 look:rounded-xl text-center text-label font-medium peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring",
                  chosen ? "bg-accent text-accent-foreground" : "text-foreground",
                )}
              >
                {option.label}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
