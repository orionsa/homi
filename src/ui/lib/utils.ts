import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * tailwind-merge, told about our own type scale (src/ui/tokens.css). Without
 * this it reads "text-title" as a colour and drops it when a text colour such
 * as "text-foreground" comes next.
 */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: [
        "summary",
        "summary-md",
        "summary-sm",
        "display",
        "title",
        "subtitle",
        "body",
        "caption",
        "label",
      ],
    },
  },
});

/**
 * Joins class names, letting a later Tailwind class override an earlier one
 * of the same kind ("p-2" then "p-4" gives "p-4"). Used by the components.
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
