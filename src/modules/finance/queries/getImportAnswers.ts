import type { Transaction } from "@/lib/db/transaction";
import { listMembers } from "@/modules/identity";

import { requireAdult } from "../current";
import {
  importAnswersAskedSchema,
  importColumnsSchema,
  type ImportLayout,
  type ImportMatch,
} from "../schemas";

/** A house has a few; this only keeps the answer small. */
const MAX_LAYOUTS = 500;

export type ImportAnswers = {
  layouts: ImportLayout[];
  matches: ImportMatch[];
};

/**
 * What the house answered in an earlier import about tables, and about these old names
 * (spec 015, AC-6.1, AC-6.2; research R9). A match to a category that was
 * deleted, or to someone who left, isn't there: it has to be matched again.
 */
export async function getImportAnswers(tx: Transaction, asked: unknown): Promise<ImportAnswers> {
  const { house } = await requireAdult(tx);
  const { names } = importAnswersAskedSchema.parse(asked);

  // All of the house's, the latest first: only the page knows what the tab's
  // tables could be.
  const layouts = await tx
    .selectFrom("finance.import_layouts")
    .select(["titles", "kind", "columns"])
    .where("house_id", "=", house.id)
    .where("deleted_at", "is", null)
    .orderBy("updated_at", "desc")
    .limit(MAX_LAYOUTS)
    .execute();

  const known =
    names.length === 0
      ? []
      : await tx
          .selectFrom("finance.import_matches as m")
          .leftJoin("finance.categories as c", "c.id", "m.category_id")
          .select([
            "m.kind",
            "m.old_name",
            "m.skip",
            "m.category_id",
            "m.is_must",
            "m.member_id",
            "c.deleted_at as category_deleted_at",
          ])
          .where("m.house_id", "=", house.id)
          .where("m.deleted_at", "is", null)
          .where(
            "m.old_name",
            "in",
            names.map(({ oldName }) => oldName),
          )
          .execute();
  const wanted = new Set(names.map(({ kind, oldName }) => `${kind} ${oldName}`));
  const adults = new Set(
    (await listMembers(tx))
      .filter((member) => member.hasLogin && member.role !== "kid")
      .map(({ id }) => id),
  );

  return {
    layouts: layouts.flatMap(({ titles, kind, columns }) => {
      const checked = importColumnsSchema().safeParse(columns);
      return checked.success
        ? [{ titles, kind: kind as ImportLayout["kind"], columns: checked.data }]
        : [];
    }),
    matches: known.flatMap((row): ImportMatch[] => {
      if (!wanted.has(`${row.kind} ${row.old_name}`)) return [];
      const oldName = row.old_name;
      if (row.kind === "must") return [{ kind: "must", oldName, isMust: row.is_must ?? true }];
      if (row.kind === "category") {
        if (row.skip) return [{ kind: "category", oldName, to: "skip" }];
        return row.category_id !== null && row.category_deleted_at === null
          ? [{ kind: "category", oldName, to: { id: row.category_id } }]
          : [];
      }
      if (row.skip) return [{ kind: "income", oldName, to: "skip" }];
      return row.member_id === null || adults.has(row.member_id)
        ? [{ kind: "income", oldName, to: { memberId: row.member_id } }]
        : [];
    }),
  };
}
