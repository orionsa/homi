"use client";

import { useId } from "react";

import { cn } from "../lib/utils";
import { categoryColorBackground, type CategoryColor } from "../category-colors";
import { UserText } from "./UserText";

export type CategoryChoice = {
  id: string;
  /** The name in the person's language: a default category's translation, or the name the house gave it. */
  name: string;
  emoji: string;
  /** The circle behind the emoji: one of the 24 category colours. */
  color: CategoryColor;
};

export type CategoryPickerProps = {
  /** Shown above the grid, and the group's name for screen readers. */
  legend: string;
  /** In the house's order. Hidden categories are left out by the caller. */
  categories: readonly CategoryChoice[];
  /** The chosen category's id, or null for none yet. */
  value: string | null;
  onChange: (id: string) => void;
  /** For forms: the chosen category's id is sent under this name. */
  name?: string;
  disabled?: boolean;
};

/**
 * The house's categories as a grid of emoji and name, one of them chosen
 * (spec 003, research R15). Native radio buttons, so arrow keys move between
 * categories and forms send the choice; each category is a tap area well over
 * 44 × 44, and the chosen one is outlined in the house accent. Three to a
 * row on a phone, four on wider screens. The arrow keys follow the house's
 * order (the next category), not the rows.
 */
export function CategoryPicker({
  legend,
  categories,
  value,
  onChange,
  name,
  disabled = false,
}: CategoryPickerProps) {
  const groupName = useId();
  return (
    <fieldset
      disabled={disabled}
      className={cn("flex w-full flex-col gap-2", disabled && "opacity-50")}
    >
      <legend className="mb-2 text-start text-label font-medium text-foreground">{legend}</legend>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {categories.map((category) => {
          const chosen = category.id === value;
          return (
            <label key={category.id} className="flex min-h-20 min-w-11 cursor-pointer">
              <input
                type="radio"
                name={name ?? groupName}
                value={category.id}
                checked={chosen}
                onChange={() => onChange(category.id)}
                className="peer sr-only"
              />
              <span
                className={cn(
                  "flex min-w-0 flex-1 flex-col items-center gap-1 rounded-lg border-2 bg-card px-1 py-2 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring",
                  chosen
                    ? "border-accent look:bg-accent look:text-accent-foreground"
                    : "border-transparent look:bg-muted",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "flex size-9 shrink-0 items-center justify-center rounded-full text-subtitle",
                    categoryColorBackground[category.color],
                  )}
                >
                  {category.emoji}
                </span>
                <span
                  className={cn(
                    "line-clamp-2 w-full text-center text-caption text-foreground [overflow-wrap:anywhere]",
                    chosen && "look:text-accent-foreground",
                  )}
                >
                  <UserText>{category.name}</UserText>
                </span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
