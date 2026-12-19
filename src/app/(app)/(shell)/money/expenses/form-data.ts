import "server-only";

import { getTranslations } from "next-intl/server";

import type { Transaction } from "@/lib/db/transaction";
import { listCategories, listStores, searchTags } from "@/modules/finance";
import { getMemberLabels, listMembers } from "@/modules/identity";
import { isCategoryColor, type CategoryChoice } from "@/ui";

import { categoryNamer } from "../money-server";

/**
 * What the expense form offers (spec 003, AC-1.1, AC-1.4): the house's
 * visible categories in order, its adults and admins as payers, and every
 * active member for "for whom". When editing, the expense's own category and
 * payer stay offered even if the category was hidden or the payer left
 * since, so saving other changes never changes them by accident.
 */
export async function expenseFormData(
  tx: Transaction,
  keep: { categoryId?: string; paidBy?: string } = {},
): Promise<{
  categories: CategoryChoice[];
  payers: { id: string; name: string }[];
  members: { id: string; name: string }[];
  tagOptions: { id: string; name: string }[];
  storeOptions: { id: string; name: string }[];
}> {
  const nameOf = await categoryNamer();
  const t = await getTranslations("money.expense");
  const all = await listCategories(tx, { includeHidden: true });
  const categories = all
    .filter((category) => !category.hidden || category.id === keep.categoryId)
    .map((category) => ({
      id: category.id,
      name: nameOf(category),
      emoji: category.emoji,
      color: isCategoryColor(category.color) ? category.color : 1,
    }));

  const active = await listMembers(tx);
  const payers = active
    .filter((member) => member.hasLogin && member.role !== "kid")
    .map((member) => ({ id: member.id, name: member.displayName }));
  if (keep.paidBy && !payers.some((payer) => payer.id === keep.paidBy)) {
    const label = (await getMemberLabels(tx, [keep.paidBy])).get(keep.paidBy);
    if (label) payers.push({ id: keep.paidBy, name: t("formerPayer", { name: label.name }) });
  }
  const members = active.map((member) => ({ id: member.id, name: member.displayName }));
  const tagOptions = await searchTags(tx);
  const storeOptions = (await listStores(tx)).map(({ id, name }) => ({ id, name }));
  return { categories, payers, members, tagOptions, storeOptions };
}
