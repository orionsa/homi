import { useTranslations } from "next-intl";

import { formatMoney, isolate } from "@/lib/format";
import type { CategoryTarget } from "@/lib/sheet-import";

import type { Answers } from "./import-answers";
import type { ImportHouse, Matching } from "./import-matches";

export type MatchProps = {
  answers: Answers;
  onChange: (answers: Answers) => void;
  house: ImportHouse;
  matching: Matching;
  /** Whether what's still missing is pointed out: after the first try to go on. */
  showErrors: boolean;
};

/** "3 rows · ₪420.00" */
export function useRowsAndSum() {
  const t = useTranslations("import");
  return ({ rows, sum }: { rows: number; sum: number }) =>
    t("rowsAndSum", { count: rows, sum: isolate(formatMoney(sum)) });
}

/** A category's name on this screen: one of the house's, or one this import will make. */
export function useCategoryName(house: ImportHouse, matching: Matching) {
  const t = useTranslations("import");
  return (target: CategoryTarget): string => {
    if ("ref" in target) {
      const made = matching.newCategories.find(({ ref }) => ref === target.ref);
      return t("newCategoryNamed", { name: isolate(made?.name ?? "") });
    }
    const category = house.categories.find(({ id }) => id === target.id);
    if (!category) return "";
    return category.hidden ? t("hiddenCategory", { name: isolate(category.name) }) : category.name;
  };
}
