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

/** A default category's name in both languages, as a house may have written it elsewhere (spec 015, AC-2.2). */
export const defaultCategoryNames = (key: DefaultCategoryKey): string[] =>
  [he, en].map((messages) => messages.financeCategories[key]);
