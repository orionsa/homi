"use client";

/**
 * Written in the style of shadcn/ui's checkbox (radix-nova) on Radix's
 * Checkbox, adapted to Homi's tokens (src/ui/tokens.css). Screens use the
 * Checkbox component in src/ui/components, never this file.
 *
 * Radix draws a button with role "checkbox" that announces checked or not,
 * toggles with Space, and works inside forms (it adds a hidden input when it
 * has a name).
 */
import * as React from "react";
import { Checkbox as CheckboxPrimitive } from "radix-ui";

import { cn } from "@/ui/lib/utils";

function Checkbox({ className, ...props }: React.ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn("group cursor-pointer outline-none disabled:cursor-not-allowed", className)}
      {...props}
    />
  );
}

const CheckboxIndicator = CheckboxPrimitive.Indicator;

export { Checkbox, CheckboxIndicator };
