import { useTranslations } from "next-intl";

import { formatMoney, isolate } from "@/lib/format";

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
