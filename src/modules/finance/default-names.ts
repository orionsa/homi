import en from "../../../messages/en.json";
import he from "../../../messages/he.json";

import type { DefaultCategoryKey } from "./schemas";

/**
 * The default categories' names in both languages (messages/*.json
 * "financeCategories"). A house's own category may not take one of them
 * (spec 003, research R11), except a default category taking back its own.
 */
export function defaultCategoryKeyNamed(name: string): DefaultCategoryKey | null {
  const wanted = name.toLocaleLowerCase();
  for (const messages of [he, en]) {
    for (const [key, value] of Object.entries(messages.financeCategories)) {
      if (value.toLocaleLowerCase() === wanted) return key as DefaultCategoryKey;
    }
  }
  return null;
}

/**
 * The default categories' names in both languages, or only one category's: what
 * an old spreadsheet may call it, and what a new category can't be called
 * (spec 015, AC-2.2, AC-2.3).
 */
export const defaultCategoryNames = (key?: DefaultCategoryKey): string[] =>
  [he, en].flatMap(({ financeCategories }) =>
    key === undefined ? Object.values(financeCategories) : [financeCategories[key]],
  );
