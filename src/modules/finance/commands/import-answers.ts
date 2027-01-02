import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import type { ImportLayout, ImportMatch } from "../schemas";

/**
 * Remembers what the adult said about a spreadsheet's tables and old names
 * (spec 015, AC-6.1, AC-6.2; research R9): one answer per table and per name,
 * the latest winning. Called only by `importMoney`, in its transaction.
 */
export async function rememberAnswers(
  tx: Transaction,
  houseId: string,
  layouts: readonly ImportLayout[],
  matches: readonly ImportMatch[],
  /** The id of each category, also of the ones this import just made. */
  categoryId: (target: { id: string } | { ref: string }) => string,
): Promise<void> {
  // In the same order for everyone, so two imports at once wait for each
  // other instead of blocking each other.
  const tables = [...new Map(layouts.map((layout) => [layout.titles, layout])).values()].sort(
    byText((layout) => layout.titles),
  );
  if (tables.length > 0) {
    await tx
      .insertInto("finance.import_layouts")
      .values(
        tables.map(({ titles, kind, columns }) => ({
          house_id: houseId,
          titles,
          kind,
          columns: sql`(${JSON.stringify(columns)}::text)::jsonb`,
        })),
      )
      .onConflict((conflict) =>
        conflict
          .columns(["house_id", "titles"])
          .where("deleted_at", "is", null)
          .doUpdateSet((row) => ({
            kind: row.ref("excluded.kind"),
            columns: row.ref("excluded.columns"),
          })),
      )
      .execute();
  }

  const key = ({ kind, oldName }: ImportMatch) => `${kind} ${oldName}`;
  const names = [...new Map(matches.map((match) => [key(match), match])).values()].sort(
    byText(key),
  );
  if (names.length > 0) {
    await tx
      .insertInto("finance.import_matches")
      .values(
        names.map((match) => ({
          house_id: houseId,
          kind: match.kind,
          old_name: match.oldName,
          skip: match.kind !== "must" && match.to === "skip",
          category_id:
            match.kind === "category" && match.to !== "skip" ? categoryId(match.to) : null,
          is_must: match.kind === "must" ? match.isMust : null,
          member_id: match.kind === "income" && match.to !== "skip" ? match.to.memberId : null,
        })),
      )
      .onConflict((conflict) =>
        conflict
          .columns(["house_id", "kind", "old_name"])
          .where("deleted_at", "is", null)
          .doUpdateSet((row) => ({
            skip: row.ref("excluded.skip"),
            category_id: row.ref("excluded.category_id"),
            is_must: row.ref("excluded.is_must"),
            member_id: row.ref("excluded.member_id"),
          })),
      )
      .execute();
  }
}

const byText =
  <T>(text: (value: T) => string) =>
  (a: T, b: T) =>
    text(a) < text(b) ? -1 : 1;
