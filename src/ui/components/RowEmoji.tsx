import { cn } from "../lib/utils";
import { rowIconLook } from "./row-styles";

/** The emoji at a row's start (a category's), on a soft fill in the new look (spec 012). */
export function RowEmoji({ emoji }: { emoji: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn("w-8 shrink-0 text-center text-title", rowIconLook, "look:text-subtitle")}
    >
      {emoji}
    </span>
  );
}
