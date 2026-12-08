import type { ReactNode } from "react";

import { cn } from "../lib/utils";
import { UserText } from "./UserText";

export type TextVariant = "display" | "title" | "subtitle" | "body" | "caption" | "label";
export type TextTone = "default" | "muted" | "danger" | "success" | "accent";
export type TextWeight = "regular" | "medium" | "bold";
export type TextElement =
  "h1" | "h2" | "h3" | "h4" | "p" | "span" | "div" | "label" | "legend" | "strong";

export type TextProps = {
  variant?: TextVariant;
  tone?: TextTone;
  weight?: TextWeight;
  /** The HTML element; defaults to a sensible one for the variant (display → h1). */
  as?: TextElement;
  /** One line, cut with "…" when too long. */
  truncate?: boolean;
  /**
   * The text is something a person typed, such as a name: it keeps its own
   * direction on a screen in the other language (see UserText).
   */
  userText?: boolean;
  /** For `as="label"`: the id of the field it names. */
  htmlFor?: string;
  id?: string;
  children: ReactNode;
};

const variantClass: Record<TextVariant, string> = {
  display: "text-display",
  title: "text-title",
  subtitle: "text-subtitle",
  body: "text-body",
  caption: "text-caption",
  label: "text-label",
};

const defaultElement: Record<TextVariant, TextElement> = {
  display: "h1",
  title: "h2",
  subtitle: "h3",
  body: "p",
  caption: "p",
  label: "span",
};

const defaultWeight: Record<TextVariant, TextWeight> = {
  display: "bold",
  title: "bold",
  subtitle: "medium",
  body: "regular",
  caption: "regular",
  label: "medium",
};

const toneClass: Record<TextTone, string> = {
  default: "text-foreground",
  muted: "text-muted-foreground",
  danger: "text-danger",
  success: "text-success",
  accent: "text-accent",
};

const weightClass: Record<TextWeight, string> = {
  regular: "font-normal",
  medium: "font-medium",
  bold: "font-bold",
};

/** All text in the app (contracts/ui-components.md). Aligns to the start of the line. */
export function Text({
  variant = "body",
  tone = "default",
  weight,
  as,
  truncate = false,
  userText = false,
  htmlFor,
  id,
  children,
}: TextProps) {
  const Element = as ?? defaultElement[variant];
  return (
    <Element
      id={id}
      htmlFor={Element === "label" ? htmlFor : undefined}
      className={cn(
        "text-start",
        variantClass[variant],
        toneClass[tone],
        weightClass[weight ?? defaultWeight[variant]],
        truncate && "truncate",
      )}
    >
      {userText ? <UserText truncate={truncate}>{children}</UserText> : children}
    </Element>
  );
}
