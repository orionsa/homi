import Link from "next/link";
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
  /** Makes it a link to another page that looks like a button (for example "Profile"). */
  href?: string;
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
  href,
  type = "button",
  children,
  ...rest
}: ButtonProps) {
  const content = (
    <>
      {loading ? <Spinner /> : icon ? <IconGlyph icon={icon} /> : null}
      <span>{children}</span>
    </>
  );
  if (href) {
    return (
      <ButtonPrimitive
        asChild
        variant={buttonVariantToPrimitive[variant]}
        size={buttonSizeToPrimitive[size]}
        className={cn(fullWidth && "w-full")}
      >
        <Link href={href} id={rest.id}>
          {content}
        </Link>
      </ButtonPrimitive>
    );
  }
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
      {content}
    </ButtonPrimitive>
  );
}
