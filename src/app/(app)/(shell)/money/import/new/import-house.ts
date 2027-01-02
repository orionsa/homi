import "server-only";

import type { Transaction } from "@/lib/db/transaction";
import { defaultCategoryNames, listCategories } from "@/modules/finance";
import { listMembers } from "@/modules/identity";

import { categoryNamer } from "../../money-server";
import type { ImportHouse } from "./import-matches";

/** What the import's page needs to know about the house: its adults and its categories, hidden ones too. */
export async function importHouse(tx: Transaction, me: string): Promise<ImportHouse> {
  const nameOf = await categoryNamer();
  const categories = (await listCategories(tx, { includeHidden: true })).map((category) => ({
    id: category.id,
    name: nameOf(category),
    hidden: category.hidden,
    names:
      category.name !== null
        ? [category.name]
        : category.defaultKey
          ? defaultCategoryNames(category.defaultKey)
          : [],
  }));
  const own = categories.flatMap(({ names }) => names);
  return {
    me,
    adults: (await listMembers(tx))
      .filter((member) => member.hasLogin && member.role !== "kid")
      .map((member) => ({ id: member.id, name: member.displayName })),
    categories,
    takenNames: [...new Set([...own, ...defaultCategoryNames()])].map((name) =>
      name.toLocaleLowerCase(),
    ),
  };
}
