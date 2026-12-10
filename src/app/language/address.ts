import { z } from "zod";

import { locales } from "@/i18n/locale";
import { safeNext, signInUrl } from "@/lib/safe-next";

/** The pages that show the language switch. */
export const SWITCH_PAGES = ["welcome", "privacy", "terms", "sign-in"] as const;
export type SwitchPage = (typeof SWITCH_PAGES)[number];

export const chooseLanguageSchema = z.object({
  to: z.enum(locales),
  page: z.enum(SWITCH_PAGES).catch("welcome"),
  next: z.string().optional(),
});

/** Where a page reloads after the switch: same-site addresses only (spec 004, AC-4.1). */
export function pageAddress(page: SwitchPage, next?: string): string {
  if (page === "privacy") return "/privacy";
  if (page === "terms") return "/terms";
  if (page === "sign-in") return signInUrl(safeNext(next));
  return "/";
}
