import type { MouseEventHandler } from "react";

import { IconGlyph, type Icon } from "../icons";
import { Button as ButtonPrimitive } from "../primitives/button";
import { buttonVariantToPrimitive } from "./Button";

export type IconButtonVariant = "primary" | "secondary" | "ghost";
export type IconButtonSize = "sm" | "md" | "lg";

export type IconButtonProps = {
  icon: Icon;
  /** Required: what the button does, read out by screen readers ("Back", "Add task"). */
  label: string;
  variant?: IconButtonVariant;
  size?: IconButtonSize;
  disabled?: boolean;
  type?: "button" | "submit" | "reset";
  onClick?: MouseEventHandler<HTMLButtonElement>;
  id?: string;
};

const sizeToPrimitive = { sm: "icon-sm", md: "icon", lg: "icon-lg" } as const;

/** An icon-only action (contracts/ui-components.md). Directional icons mirror in right-to-left. */
export function IconButton({
  icon,
  label,
  variant = "ghost",
  size = "md",
  type = "button",
  ...rest
}: IconButtonProps) {
  return (
    <ButtonPrimitive
      {...rest}
      type={type}
      variant={buttonVariantToPrimitive[variant]}
      size={sizeToPrimitive[size]}
      aria-label={label}
      title={label}
    >
      <IconGlyph icon={icon} />
    </ButtonPrimitive>
  );
}
