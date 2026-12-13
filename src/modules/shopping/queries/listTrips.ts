import { sql } from "kysely";
import { z } from "zod";

import type { Transaction } from "@/lib/db/transaction";
import { toAgorot } from "@/lib/money";
import { listExpensesBySource, listStores, type SourcedExpense } from "@/modules/finance";
import { getMemberLabels, type MemberLabel } from "@/modules/identity";

import { requireMember } from "../current";
import { idSchema } from "../schemas";

/** One side of a trip's receipt as money has it now (research R5). */
export type TripAmount = {
  /** Its expense in money; null when the amount was 0 (no expense was made). */
  expenseId: string | null;
  /** In agorot: the expense's amount now, or 0 with no expense. */
  amount: number;
  /** As typed at finish, in agorot. */
  typed: number;
  /** The expense's amount differs from what was typed. */
  changed: boolean;
  /** The expense was deleted in money (its amount doesn't count). */
  deleted: boolean;
};

export type TripSummary = {
  id: string;
  list: {
    id: string;
    kind: "recurring" | "quick";
    isMain: boolean;
    /** As in `ListSummary`: null on the main list and an unnamed quick list. */
    name: string | null;
    createdAt: Date;
  };
  finishedAt: Date;
  /** Null when unknown (an erased account). */
  finishedBy: MemberLabel | null;
  /** Null if the store is no longer in money. */
  storeName: string | null;
  must: TripAmount;
  notMust: TripAmount;
  /** The amounts that count now: not deleted ones. */
  total: number;
};

/** How many trips one page of history shows. */
export const TRIPS_PER_PAGE = 50;

const listTripsSchema = z.object({
  listId: idSchema.optional(),
  /** The trip after which to go on (the last one shown): older trips only. */
  after: idSchema.optional(),
});

type TripRow = {
  id: string;
  list_id: string;
  kind: string;
  is_main: boolean;
  name: string | null;
  list_created_at: Date;
  finished_at: Date | null;
  finished_by: string | null;
  store_id: string | null;
  must_amount: string | null;
  not_must_amount: string | null;
  must_expense_id: string | null;
  not_must_expense_id: string | null;
};

/**
 * Finished trips of every list of the house, quick lists included, newest
 * first (spec 005, AC-5.1, AC-5.4; research R5), or of one list. Each with
 * its date, store, who finished it, and money's current amounts. A deleted
 * list's trips stay (AC-3.6). One page at a time:
 * `after` is the last trip of the page before. `hasMore` says whether older
 * trips remain.
 */
export async function listTrips(
  tx: Transaction,
  input: unknown = {},
): Promise<{ trips: TripSummary[]; hasMore: boolean }> {
  const { house } = await requireMember(tx);
  const { listId, after } = listTripsSchema.parse(input ?? {});

  let query = tripQuery(tx, house.id);
  if (listId) query = query.where("t.list_id", "=", listId);
  if (after) {
    // Compared in the database, which keeps microseconds (a JS Date doesn't).
    // An id that isn't a finished trip of the house starts from the newest.
    query = query.where(
      sql<boolean>`(t.finished_at, t.id) < coalesce((
        select (a.finished_at, a.id) from shopping.trips a
        where a.id = ${after} and a.house_id = ${house.id} and a.finished_at is not null
      ), ('infinity'::timestamptz, ${after}::uuid))`,
    );
  }
  const rows = await query
    .orderBy("t.finished_at", "desc")
    .orderBy("t.id", "desc")
    .limit(TRIPS_PER_PAGE + 1)
    .execute();
  const page = rows.slice(0, TRIPS_PER_PAGE);
  return { trips: await summaries(tx, page), hasMore: rows.length > TRIPS_PER_PAGE };
}

/**
 * The house's finished, undeleted trips with their list. A deleted list's
 * trips stay (AC-3.6, FR-012), so its expenses' links in money still work.
 */
export function tripQuery(tx: Transaction, houseId: string) {
  return tx
    .selectFrom("shopping.trips as t")
    .innerJoin("shopping.lists as l", "l.id", "t.list_id")
    .select([
      "t.id",
      "t.list_id",
      "l.kind",
      "l.is_main",
      "l.name",
      "l.created_at as list_created_at",
      "t.finished_at",
      "t.finished_by",
      "t.store_id",
      "t.must_amount",
      "t.not_must_amount",
      "t.must_expense_id",
      "t.not_must_expense_id",
    ])
    .where("t.house_id", "=", houseId)
    .where("l.house_id", "=", houseId)
    .where("t.finished_at", "is not", null)
    .where("t.deleted_at", "is", null);
}

/** Trips as history shows them, with money's amounts, the store and who finished. */
export async function summaries(tx: Transaction, rows: TripRow[]): Promise<TripSummary[]> {
  if (rows.length === 0) return [];
  const expenses = await listExpensesBySource(
    tx,
    "shopping",
    rows.map((row) => row.id),
  );
  const byId = new Map(expenses.map((expense) => [expense.id, expense]));
  const stores = new Map(
    (await listStores(tx, { includeHidden: true })).map((store) => [store.id, store.name]),
  );
  const labels = await getMemberLabels(
    tx,
    rows.map((row) => row.finished_by).filter((id): id is string => id !== null),
  );
  return rows.map((row) => {
    const must = amountOf(row.must_expense_id, row.must_amount, byId);
    const notMust = amountOf(row.not_must_expense_id, row.not_must_amount, byId);
    return {
      id: row.id,
      list: {
        id: row.list_id,
        kind: row.kind === "quick" ? "quick" : "recurring",
        isMain: row.is_main,
        name: row.name,
        createdAt: row.list_created_at,
      },
      finishedAt: row.finished_at!,
      finishedBy: row.finished_by ? (labels.get(row.finished_by) ?? null) : null,
      storeName: row.store_id ? (stores.get(row.store_id) ?? null) : null,
      must,
      notMust,
      total: (must.deleted ? 0 : must.amount) + (notMust.deleted ? 0 : notMust.amount),
    };
  });
}

function amountOf(
  expenseId: string | null,
  typedAmount: string | null,
  expenses: Map<string, SourcedExpense>,
): TripAmount {
  const typed = typedAmount === null ? 0 : toAgorot(typedAmount);
  const expense = expenseId ? expenses.get(expenseId) : undefined;
  if (!expenseId || !expense) {
    // No expense was made (0), or it's gone from the house's money altogether.
    return { expenseId: null, amount: typed, typed, changed: false, deleted: expenseId !== null };
  }
  return {
    expenseId,
    amount: expense.amount,
    typed,
    changed: !expense.deleted && expense.amount !== typed,
    deleted: expense.deleted,
  };
}
