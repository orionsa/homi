import { X } from "lucide-react";

import { IconGlyph, type Icon } from "../icons";
import { cn } from "../lib/utils";
import { memberColorBackground, type MemberColor } from "../member-colors";
import { Badge } from "../primitives/badge";

export type ChipTone = "neutral" | "accent" | "success" | "warning" | "danger";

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
    /** The chip's text. */
    children: string;
  };

const toneClass: Record<ChipTone, string> = {
  neutral: "bg-muted text-foreground",
  accent: "border-accent bg-card text-accent",
  success: "border-success bg-card text-success",
  warning: "border-warning bg-card text-warning",
  danger: "border-danger bg-card text-danger",
};

/** A short label: a status, a member tag, a filter or a category (contracts/ui-components.md). */
export function Chip({
  tone,
  memberColor,
  icon,
  selected = false,
  onRemove,
  removeLabel,
  children,
}: ChipProps) {
  const colour = selected
    ? "bg-accent text-accent-foreground"
    : memberColor !== undefined
      ? cn(memberColorBackground[memberColor], "text-member-foreground")
      : toneClass[tone ?? "neutral"];
  return (
    <Badge className={cn(colour, onRemove && "pe-0")} data-selected={selected || undefined}>
      {icon ? <IconGlyph icon={icon} /> : null}
      <span>{children}</span>
      {onRemove ? (
        // The visible circle is small, but the button around it is 44 × 44.
        <button
          type="button"
          onClick={onRemove}
          aria-label={removeLabel}
          className="-my-1.5 flex size-11 items-center justify-center rounded-full"
        >
          <X aria-hidden="true" focusable="false" className="size-4" />
        </button>
      ) : null}
    </Badge>
  );
}
