import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { toAgorot } from "@/lib/money";
import { firstDayOf, monthOf, todayIn, type Day, type Month } from "@/lib/months";
import { getMemberLabels, type MemberLabel } from "@/modules/identity";

import { requireMember } from "../current";
import { FinanceError } from "../errors";
import { idSchema, monthSchema } from "../schemas";

/** One month's income entry as screens show it (spec 003, AC-4.5). */
export type IncomeEntry = {
  id: string;
  source: "recurring" | "one_off";
  /** For a recurring month: its recurring income. */
  incomeId: string | null;
  /** The recurring income's name, or the one-off entry's description (null when it has none). */
  name: string | null;
  amount: number;
  month: Month;
  receivedOn: Day;
  description: string | null;
  /** Whose: a member, or null for the household. */
  memberId: string | null;
  owner: MemberLabel | null;
  /** It came from an import of an old spreadsheet (spec 015, AC-1.10). */
  imported: boolean;
};

type EntryRow = {
  id: string;
  source: string;
  income_id: string | null;
  income_name: string | null;
  amount: string;
  month: string;
  received_on: string;
  description: string | null;
  member_id: string | null;
  import_id: string | null;
};

function entriesQuery(tx: Transaction, houseId: string) {
  return tx
    .selectFrom("finance.income_entries as e")
    .leftJoin("finance.incomes as i", "i.id", "e.income_id")
    .select([
      "e.id",
      "e.source",
      "e.income_id",
      "i.name as income_name",
      sql<string>`e.amount::text`.as("amount"),
      sql<string>`to_char(e.month, 'YYYY-MM')`.as("month"),
      sql<string>`e.received_on::text`.as("received_on"),
      "e.description",
      "e.member_id",
      "e.import_id",
    ])
    .where("e.house_id", "=", houseId);
}

async function withOwners(tx: Transaction, rows: EntryRow[]): Promise<IncomeEntry[]> {
  const labels = await getMemberLabels(
    tx,
    rows.flatMap((row) => (row.member_id ? [row.member_id] : [])),
  );
  return rows.map((row) => ({
    id: row.id,
    source: row.source as IncomeEntry["source"],
    incomeId: row.income_id,
    name: row.income_name ?? row.description,
    amount: toAgorot(row.amount),
    month: row.month,
    receivedOn: row.received_on,
    description: row.description,
    memberId: row.member_id,
    owner: row.member_id ? (labels.get(row.member_id) ?? null) : null,
    imported: row.import_id !== null,
  }));
}

/** A month's income entries (AC-4.5): recurring first, then one-off by date. */
export async function listMonthIncome(tx: Transaction, month: string): Promise<IncomeEntry[]> {
  const { house } = await requireMember(tx);
  const which = monthSchema.parse(month);
  const rows = await entriesQuery(tx, house.id)
    .where(sql<boolean>`e.month = ${firstDayOf(which)}::date`)
    .where("e.deleted_at", "is", null)
    .orderBy("e.source", "desc")
    .orderBy("e.received_on")
    .orderBy("e.id")
    .execute();
  return withOwners(tx, rows);
}

/** One entry that isn't deleted; another house's or an unknown id is `not-found`. */
export async function getIncomeEntry(tx: Transaction, id: string): Promise<IncomeEntry> {
  const { house } = await requireMember(tx);
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) throw new FinanceError("not-found");
  const row = await entriesQuery(tx, house.id)
    .where("e.id", "=", parsed.data)
    .where("e.deleted_at", "is", null)
    .executeTakeFirst();
  if (!row) throw new FinanceError("not-found");
  return (await withOwners(tx, [row]))[0]!;
}

/** Recurring income as screens show it (AC-4.1, AC-4.6). */
export type RecurringIncome = {
  id: string;
  name: string;
  memberId: string | null;
  owner: MemberLabel | null;
  /** This month's amount (or the first month's, before it starts). */
  amount: number;
  startsMonth: Month;
  endsMonth: Month | null;
  /** Ended: its end month is before this month. */
  ended: boolean;
};

async function loadIncomes(tx: Transaction, houseId: string, onlyId?: string) {
  let query = tx
    .selectFrom("finance.incomes")
    .select([
      "id",
      "name",
      "member_id",
      sql<string>`to_char(starts_month, 'YYYY-MM')`.as("starts_month"),
      sql<string | null>`to_char(ends_month, 'YYYY-MM')`.as("ends_month"),
    ])
    .where("house_id", "=", houseId)
    .where("deleted_at", "is", null)
    .orderBy("created_at")
    .orderBy("id");
  if (onlyId !== undefined) query = query.where("id", "=", onlyId);
  const incomes = await query.execute();
  if (incomes.length === 0) return [];
  const versions = await tx
    .selectFrom("finance.income_versions")
    .select([
      "income_id",
      sql<string>`to_char(effective_month, 'YYYY-MM')`.as("effective_month"),
      sql<string>`amount::text`.as("amount"),
    ])
    .where(
      "income_id",
      "in",
      incomes.map((income) => income.id),
    )
    .where("deleted_at", "is", null)
    .orderBy("effective_month")
    .execute();
  return incomes.map((income) => ({
    ...income,
    versions: versions.filter((version) => version.income_id === income.id),
  }));
}

/** The house's recurring income (AC-4.5): the ones still running first. */
export async function listRecurringIncome(tx: Transaction): Promise<RecurringIncome[]> {
  const { house } = await requireMember(tx);
  const thisMonth = monthOf(todayIn(house.timeZone));
  const incomes = await loadIncomes(tx, house.id);
  const labels = await getMemberLabels(
    tx,
    incomes.flatMap((income) => (income.member_id ? [income.member_id] : [])),
  );
  return incomes
    .map((income) => {
      const version =
        income.versions.filter((each) => each.effective_month <= thisMonth).at(-1) ??
        income.versions[0];
      return {
        id: income.id,
        name: income.name,
        memberId: income.member_id,
        owner: income.member_id ? (labels.get(income.member_id) ?? null) : null,
        amount: version ? toAgorot(version.amount) : 0,
        startsMonth: income.starts_month,
        endsMonth: income.ends_month,
        ended: income.ends_month !== null && income.ends_month < thisMonth,
      };
    })
    .sort((a, b) => Number(a.ended) - Number(b.ended));
}

/** One recurring income that isn't deleted; otherwise `not-found`. */
export async function getRecurringIncome(tx: Transaction, id: string): Promise<RecurringIncome> {
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) throw new FinanceError("not-found");
  const found = (await listRecurringIncome(tx)).find((income) => income.id === parsed.data);
  if (!found) throw new FinanceError("not-found");
  return found;
}
