import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { toAgorot } from "@/lib/money";
import type { Day, Month } from "@/lib/months";

import { requireMember } from "../current";
import { FinanceError } from "../errors";
import { idSchema } from "../schemas";

export type Tag = { id: string; name: string; archived: boolean; expenses: number };

/**
 * The house's tags (spec 003, AC-6.5–6.7): unarchived first, by name, each
 * with how many expenses (not deleted) carry it.
 */
export async function listTags(tx: Transaction): Promise<Tag[]> {
  const { house } = await requireMember(tx);
  const rows = await tx
    .selectFrom("finance.tags as t")
    .select([
      "t.id",
      "t.name",
      "t.archived_at",
      sql<number>`(select count(*)::int from finance.expense_tags x
        join finance.expenses e on e.id = x.expense_id
        where x.tag_id = t.id and x.deleted_at is null and e.deleted_at is null)`.as("expenses"),
    ])
    .where("t.house_id", "=", house.id)
    .where("t.deleted_at", "is", null)
    .orderBy(sql`t.archived_at is not null`)
    .orderBy(sql`lower(t.name)`)
    .execute();
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    archived: row.archived_at !== null,
    expenses: row.expenses,
  }));
}

/**
 * Tags to suggest while typing (AC-6.1): the house's unarchived tags whose
 * name contains the text, ignoring case. All of them for empty text.
 */
export async function searchTags(
  tx: Transaction,
  text = "",
): Promise<{ id: string; name: string }[]> {
  const { house } = await requireMember(tx);
  const typed = text.trim().slice(0, 40);
  let query = tx
    .selectFrom("finance.tags")
    .select(["id", "name"])
    .where("house_id", "=", house.id)
    .where("deleted_at", "is", null)
    .where("archived_at", "is", null)
    .orderBy(sql`lower(name)`)
    .limit(200);
  if (typed !== "") {
    const pattern = `%${typed.replace(/[\\%_]/g, (character) => `\\${character}`)}%`;
    query = query.where(sql<boolean>`name ilike ${pattern}`);
  }
  return query.execute();
}

export type TagSummary = {
  id: string;
  name: string;
  archived: boolean;
  /** What its expenses finally cost, refunds included (AC-6.3). */
  total: number;
  byCategory: { categoryId: string; total: number }[];
  byMonth: { month: Month; total: number }[];
  must: number;
  niceToHave: number;
  expenses: {
    id: string;
    description: string | null;
    categoryId: string;
    paidOn: Day;
    amount: number;
    refunded: number;
    finalCost: number;
  }[];
};

/**
 * What a tag cost (spec 003, AC-6.3, AC-6.4; research R14): what its
 * expenses finally cost over all months, by category, month and must or
 * nice-to-have, and the expenses themselves with their refunds. An expense
 * with two tags counts fully on each. Bills' expected and estimated amounts
 * never count here (a bill doesn't pass tags on).
 */
export async function getTagSummary(tx: Transaction, id: string): Promise<TagSummary> {
  const { house } = await requireMember(tx);
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) throw new FinanceError("not-found");
  const tag = await tx
    .selectFrom("finance.tags")
    .select(["id", "name", "archived_at"])
    .where("id", "=", parsed.data)
    .where("house_id", "=", house.id)
    .where("deleted_at", "is", null)
    .executeTakeFirst();
  if (!tag) throw new FinanceError("not-found");

  const tagged = tx
    .selectFrom("finance.expense_tags as x")
    .innerJoin("finance.expenses as e", "e.id", "x.expense_id")
    .innerJoin("finance.expense_months as m", "m.expense_id", "e.id")
    .where("x.tag_id", "=", tag.id)
    .where("x.deleted_at", "is", null)
    .where("e.deleted_at", "is", null)
    .where("m.deleted_at", "is", null);

  const months = await tagged
    .select([
      "e.category_id",
      "e.is_must",
      sql<string>`to_char(m.month, 'YYYY-MM')`.as("month"),
      sql<string>`sum(m.amount - m.refunded)`.as("total"),
    ])
    .groupBy(["e.category_id", "e.is_must", "m.month"])
    .execute();
  const expenses = await tagged
    .select([
      "e.id",
      "e.description",
      "e.category_id",
      sql<string>`e.paid_on::text`.as("paid_on"),
      "e.amount",
      sql<string>`sum(m.refunded)`.as("refunded"),
    ])
    .groupBy(["e.id", "e.description", "e.category_id", "e.paid_on", "e.amount"])
    .orderBy("e.paid_on", "desc")
    .execute();

  const add = <K extends string>(map: Map<K, number>, key: K, amount: number) =>
    map.set(key, (map.get(key) ?? 0) + amount);
  const byCategory = new Map<string, number>();
  const byMonth = new Map<string, number>();
  let must = 0;
  let niceToHave = 0;
  for (const row of months) {
    const amount = toAgorot(row.total);
    add(byCategory, row.category_id, amount);
    add(byMonth, row.month, amount);
    if (row.is_must) must += amount;
    else niceToHave += amount;
  }
  return {
    id: tag.id,
    name: tag.name,
    archived: tag.archived_at !== null,
    total: must + niceToHave,
    byCategory: [...byCategory]
      .map(([categoryId, total]) => ({ categoryId, total }))
      .sort((a, b) => b.total - a.total),
    byMonth: [...byMonth]
      .map(([month, total]) => ({ month, total }))
      .sort((a, b) => a.month.localeCompare(b.month)),
    must,
    niceToHave,
    expenses: expenses.map((row) => {
      const amount = toAgorot(row.amount);
      const refunded = toAgorot(row.refunded);
      return {
        id: row.id,
        description: row.description,
        categoryId: row.category_id,
        paidOn: row.paid_on,
        amount,
        refunded,
        finalCost: amount - refunded,
      };
    }),
  };
}

/** A tag on the dashboard: what its expenses finally cost, across all months. */
export type TagTotal = { tagId: string; name: string; total: number };

/**
 * The house's tags with their all-time totals (spec 009, AC-5.3; research
 * R8): tags that aren't archived or deleted, each with the month rows (paid
 * minus refunds) of its expenses that aren't deleted, over all months. The
 * same sum as `getTagSummary`'s total, for every tag in one query. ₪0 tags
 * are included; largest first, then by name. Tag totals are never added
 * together.
 */
export async function listTagTotals(tx: Transaction): Promise<TagTotal[]> {
  const { house } = await requireMember(tx);
  return tagTotalsOf(tx, house.id);
}

export async function tagTotalsOf(tx: Transaction, houseId: string): Promise<TagTotal[]> {
  const rows = await sql<{ id: string; name: string; total: string }>`
    select t.id, t.name, coalesce(sum(m.amount - m.refunded), 0)::text as total
    from finance.tags t
    left join finance.expense_tags x on x.tag_id = t.id and x.deleted_at is null
    left join finance.expenses e on e.id = x.expense_id and e.deleted_at is null
    left join finance.expense_months m on m.expense_id = e.id and m.deleted_at is null
    where t.house_id = ${houseId} and t.deleted_at is null and t.archived_at is null
    group by t.id, t.name`.execute(tx);
  return rows.rows
    .map((row) => ({ tagId: row.id, name: row.name, total: toAgorot(row.total) }))
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
}
