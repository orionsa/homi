import "server-only";

import { getLocale, getTranslations } from "next-intl/server";

import type { Transaction } from "@/lib/db/transaction";
import { formatMonth } from "@/lib/format";
import { addMonths, type Month } from "@/lib/months";
import { getMemberLabels, listMembers } from "@/modules/identity";

/**
 * Who income can belong to (spec 003, AC-4.1, AC-4.3): the household, or
 * an adult or admin of the house. A former member who already owns it stays
 * offered, so saving other changes never changes it.
 */
export async function ownerChoices(
  tx: Transaction,
  keep: string | null = null,
): Promise<{ value: string; label: string }[]> {
  const t = await getTranslations("money");
  const adults = (await listMembers(tx)).filter(
    (member) => member.hasLogin && member.role !== "kid",
  );
  const choices = [
    { value: "household", label: t("income.household") },
    ...adults.map((member) => ({ value: member.id, label: member.displayName })),
  ];
  if (keep && !adults.some((member) => member.id === keep)) {
    const label = (await getMemberLabels(tx, [keep])).get(keep);
    if (label) choices.push({ value: keep, label: t("expense.formerPayer", { name: label.name }) });
  }
  return choices;
}

/** Months around `around` (a year back, two ahead), with their names, for month choices. */
export async function monthChoices(around: Month): Promise<{ value: string; label: string }[]> {
  const locale = await getLocale();
  return Array.from({ length: 37 }, (_, index) => addMonths(around, index - 12)).map((value) => ({
    value,
    label: formatMonth(value, locale),
  }));
}
