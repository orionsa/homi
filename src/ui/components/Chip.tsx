import { X } from "lucide-react";

import { IconGlyph, type Icon } from "../icons";
import { cn } from "../lib/utils";
import { memberColorBackground, type MemberColor } from "../member-colors";
import { Badge } from "../primitives/badge";
import { UserText } from "./UserText";

/**
 * The chip's colour. Money statuses (spec 003) use: "estimate" for an
 * estimate, "info" for an expected bill, "success" for refunded, and
 * "neutral" for nice-to-have and a former member.
 */
export type ChipTone =
  "neutral" | "accent" | "success" | "warning" | "danger" | "info" | "estimate";

type Removable =
  | {
      /** Shows a remove button at the end of the chip. */
      onRemove: () => void;
      /** Required with onRemove: what the remove button says to screen readers ("Remove Dana"). */
      removeLabel: string;
    }
  | { onRemove?: undefined; removeLabel?: undefined };

type Colour =
  | { tone?: ChipTone; memberColor?: undefined }
  | {
      /** A member's colour (1–12), for member tags. */ memberColor: MemberColor;
      tone?: undefined;
    };

export type ChipProps = Colour &
  Removable & {
    icon?: Icon;
    /** Selected chips (for example an active filter) use the house accent colour. */
    selected?: boolean;
    /** Text a person typed (a tag's name): keeps its own direction, cut with "…" when too long. */
    userText?: boolean;
    /**
     * Long text that may wrap onto a second line rather than stick out of a
     * narrow column, for example "of which ₪120.00 is estimated or expected"
     * beside the month's list on a computer (spec 006, AC-2.7).
     * "look" wraps only in the new look (spec 012), and leaves today's design as it is.
     */
    wrap?: boolean | "look";
    /** The chip's text. */
    children: string;
  };

// In the new look every chip is filled, without an outline; an estimate keeps
// its dashes, which mean something. The words say what a colour means.
const toneClass: Record<ChipTone, string> = {
  neutral: "bg-muted text-foreground",
  accent: "border-accent bg-card text-accent look:border-transparent look:bg-muted",
  success: "border-success bg-card text-success look:border-transparent look:bg-muted",
  warning: "border-warning bg-card text-warning look:border-transparent look:bg-muted",
  danger: "border-danger bg-card text-danger look:border-transparent look:bg-muted",
  info: "border-info bg-card text-info look:border-transparent look:bg-muted",
  // Dashed, like estimates drawn on charts: not a real amount yet.
  estimate: "border-dashed border-muted-foreground bg-card text-muted-foreground",
};

/** A short label: a status, a member tag, a filter or a category (contracts/ui-components.md). */
export function Chip({
  tone,
  memberColor,
  icon,
  selected = false,
  onRemove,
  removeLabel,
  userText = false,
  wrap = false,
  children,
}: ChipProps) {
  const colour = selected
    ? "bg-accent text-accent-foreground"
    : memberColor !== undefined
      ? cn(memberColorBackground[memberColor], "text-member-foreground")
      : toneClass[tone ?? "neutral"];
  return (
    <Badge
      className={cn(
        colour,
        onRemove && "pe-0",
        (userText || wrap === true) && "max-w-full",
        wrap === true && "shrink py-1 whitespace-normal",
        wrap === "look" && "look:max-w-full look:shrink look:py-1 look:whitespace-normal",
      )}
      data-selected={selected || undefined}
    >
      {icon ? <IconGlyph icon={icon} /> : null}
      {userText ? (
        <span className="min-w-0">
          <UserText truncate>{children}</UserText>
        </span>
      ) : (
        <span>{children}</span>
      )}
      {onRemove ? (
        // The visible circle is small, but the button around it is 44 × 44.
        <button
          type="button"
          onClick={onRemove}
          aria-label={removeLabel}
          // New look: its focus ring is inside the chip, in the text's colour, which
          // is readable on every chip; the accent isn't, on a member's colour.
          className="-my-1.5 flex size-11 items-center justify-center rounded-full look:focus-visible:-outline-offset-8 look:focus-visible:outline-current"
        >
          <X aria-hidden="true" focusable="false" className="size-4" />
        </button>
      ) : null}
    </Badge>
  );
}
