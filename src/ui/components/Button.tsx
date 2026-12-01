import type { MouseEventHandler, ReactNode } from "react";

import { IconGlyph, Spinner, type Icon } from "../icons";
import { cn } from "../lib/utils";
import { Button as ButtonPrimitive } from "../primitives/button";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

export type ButtonProps = {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Shows a spinner and blocks presses while an action runs. */
  loading?: boolean;
  disabled?: boolean;
  /** An icon before the text (at the start of the line). */
  icon?: Icon;
  fullWidth?: boolean;
  type?: "button" | "submit" | "reset";
  onClick?: MouseEventHandler<HTMLButtonElement>;
  form?: string;
  name?: string;
  value?: string;
  id?: string;
  /** The button's text; also its name for screen readers. */
  children: ReactNode;
};

export const buttonVariantToPrimitive = {
  primary: "default",
  secondary: "secondary",
  ghost: "ghost",
  danger: "destructive",
} as const;

export const buttonSizeToPrimitive = { sm: "sm", md: "default", lg: "lg" } as const;

/** An action (contracts/ui-components.md). Only the primary variant uses the house accent colour. */
export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  disabled = false,
  icon,
  fullWidth = false,
  type = "button",
  children,
  ...rest
}: ButtonProps) {
  return (
    <ButtonPrimitive
      {...rest}
      type={type}
      variant={buttonVariantToPrimitive[variant]}
      size={buttonSizeToPrimitive[size]}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(fullWidth && "w-full")}
    >
      {loading ? <Spinner /> : icon ? <IconGlyph icon={icon} /> : null}
      <span>{children}</span>
    </ButtonPrimitive>
  );
}
