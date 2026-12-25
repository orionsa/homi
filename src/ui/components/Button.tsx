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
  /**
   * Lets a long text (a name someone typed) go onto more lines instead of
   * sticking out, so the button can sit in a row beside other buttons.
   */
  wrap?: boolean;
  /** Makes it a link to another page that looks like a button (for example "Profile"). */
  href?: string;
  /**
   * With `href`, for an address that isn't one of Homi's screens: a plain
   * link the app never opens or prepares by itself. "new-tab" keeps Homi open.
   */
  external?: "same-tab" | "new-tab";
  type?: "button" | "submit" | "reset";
  onClick?: MouseEventHandler<HTMLButtonElement>;
  form?: string;
  name?: string;
  value?: string;
  id?: string;
  /**
   * For a button that shows or hides part of the page ("More details"):
   * whether that part is shown, and its id. Screen readers announce both.
   */
  expanded?: boolean;
  controls?: string;
  /** The button's text; also its name for screen readers. */
  children: ReactNode;
};

export const buttonVariantToPrimitive = {
  primary: "default",
  secondary: "secondary",
  ghost: "ghost",
  danger: "destructive",
} as const;

const WRAP = "h-auto min-h-11 shrink py-2 text-start whitespace-normal";

export const buttonSizeToPrimitive = { sm: "sm", md: "default", lg: "lg" } as const;

/** An action (contracts/ui-components.md). Only the primary variant uses the house accent colour. */
export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  disabled = false,
  icon,
  fullWidth = false,
  wrap = false,
  href,
  external,
  type = "button",
  expanded,
  controls,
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
        className={cn(fullWidth && "w-full", wrap && WRAP)}
      >
        {external ? (
          <a
            href={href}
            id={rest.id}
            {...(external === "new-tab" ? { target: "_blank", rel: "noopener noreferrer" } : {})}
          >
            {content}
          </a>
        ) : (
          <Link href={href} id={rest.id}>
            {content}
          </Link>
        )}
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
      aria-expanded={expanded}
      aria-controls={controls}
      className={cn(fullWidth && "w-full", wrap && WRAP)}
    >
      {content}
    </ButtonPrimitive>
  );
}
