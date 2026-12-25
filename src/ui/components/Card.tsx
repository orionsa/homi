import type { ReactNode } from "react";

import { cn } from "../lib/utils";
import { Card as CardPrimitive } from "../primitives/card";

export type CardPadding = "sm" | "md" | "lg";

export type CardProps = {
  padding?: CardPadding;
  /** Makes the whole card one button (for example, open the task). */
  onPress?: () => void;
  /** The element for a static card: a list item, a section … */
  as?: "div" | "section" | "article" | "li";
  /** The id of the card's heading: a section then becomes a named region for screen readers. */
  labelledBy?: string;
  children: ReactNode;
};

const paddingClass: Record<CardPadding, string> = { sm: "p-3", md: "p-4", lg: "p-6" };

/** A surface for a block of content (contracts/ui-components.md). */
export function Card({ padding = "md", onPress, as = "div", labelledBy, children }: CardProps) {
  if (onPress) {
    return (
      <CardPrimitive
        asChild
        className={cn(
          paddingClass[padding],
          "min-h-11 w-full text-start hover:bg-muted look:active:bg-muted",
        )}
      >
        <button type="button" onClick={onPress}>
          {children}
        </button>
      </CardPrimitive>
    );
  }
  const Element = as;
  return (
    <CardPrimitive asChild className={paddingClass[padding]}>
      <Element aria-labelledby={labelledBy}>{children}</Element>
    </CardPrimitive>
  );
}
