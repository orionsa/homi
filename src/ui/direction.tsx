"use client";

import { Direction } from "radix-ui";
import type { ReactNode } from "react";

/**
 * Tells the Radix building blocks under our components (menus, sheets,
 * dialogs …) which way the page reads, including content they draw outside
 * the page's normal flow. Set once in the root layout from the language.
 */
export function DirectionProvider({ dir, children }: { dir: "rtl" | "ltr"; children: ReactNode }) {
  return <Direction.DirectionProvider dir={dir}>{children}</Direction.DirectionProvider>;
}
