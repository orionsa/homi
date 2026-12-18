import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { isProduction } from "@/lib/env";
import { toAgorot } from "@/lib/money";
import { firstDayOf, monthOf, todayIn } from "@/lib/months";
import { readReleaseSwitch } from "@/lib/release";
import { listAdults } from "@/modules/identity";
import { enqueue } from "@/modules/notifications";

import {
  alertToSend,
  budgetPercent,
  thresholdsReached,
  type BudgetThreshold,
} from "./arithmetic/budgetMonth";
import { requireMember } from "./current";

/**
 * Budget alerts (spec 009, User Story 2; research R3;
 * contracts/finance-module.md, `checkBudgetAlerts`).
 *
 * Every finance command that changes what an expense, refund, bill payment
 * or budget adds up to calls this at its end, inside its own transaction,
 * with the categories it touched. For each of them that has a budget in the
 * house's **current month**, it:
 *
 * 1. adds up the category's real spending this month: its expenses' month
 *    rows minus their refunds, for expenses that aren't deleted. Bills not
 *    yet paid (expected or estimated) are never part of it (AC-2.6);
 * 2. works out which thresholds that reaches: 80 from 80% of the budget, 100
 *    from 100%, in whole agorot;
 * 3. claims each reached threshold in `finance.budget_alerts_sent`. The
 *    table's unique index means only one change ever claims a threshold,
 *    even when two are saved at the same moment, and a claim stays when
 *    spending drops again (AC-2.4);
 * 4. sends at most one alert to every adult of the house, the one who caused
 *    it included (AC-2.5): 100% if it claimed 100, otherwise 80% if it
 *    claimed 80. A jump past both records both and sends only 100% (AC-2.3).
 *
 * It looks only at where spending is now and what was already sent, so a
 * budget set below what's already spent alerts at once (AC-2.8), and a
 * change dated in another month adds nothing to this month (AC-2.7). If the
 * change that called it fails, its claims and notifications are undone with
 * it (FR-015).
 *
 * In production it does nothing while `dashboard` or `notifications` is off:
 * no claim is recorded, so turning them on later starts cleanly (AC-8.5).
 */
export async function checkBudgetAlerts(
  tx: Transaction,
  categoryIds: readonly (string | null | undefined)[],
): Promise<void> {
  const ids = [...new Set(categoryIds.filter((id): id is string => Boolean(id)))];
  if (ids.length === 0) return;
  if (isProduction(process.env)) {
    if (!(await readReleaseSwitch(tx, "dashboard"))) return;
    if (!(await readReleaseSwitch(tx, "notifications"))) return;
  }

  const { house } = await requireMember(tx);
  const month = monthOf(todayIn(house.timeZone));
  const firstDay = firstDayOf(month);

  // Changes to the same category take turns from here: each takes a lock
  // per category (in a fixed order, so two changes can't wait on each
  // other) until it commits. The next one then adds up spending with the
  // first one's expense included, so two small changes saved at the same
  // moment can't both miss a threshold. An advisory lock, not a row lock:
  // saving an expense already holds a light lock on its category's row,
  // and two changes upgrading it would wait on each other.
  for (const id of [...ids].sort()) {
    await sql`select pg_advisory_xact_lock(hashtextextended(${`budget-alerts:${id}`}, 0))`.execute(
      tx,
    );
  }

  // Each category's budget this month (the latest row on or before it) and
  // its real spending this month, in one query.
  const { rows } = await sql<{
    category_id: string;
    default_key: string | null;
    name: string | null;
    budget: string;
    spent: string;
  }>`
    with budget as (
      select distinct on (b.category_id) b.category_id, b.amount
      from finance.budgets b
      where b.house_id = ${house.id}
        and b.category_id = any(${ids}::uuid[])
        and b.starts_on <= ${firstDay}::date
        and b.deleted_at is null
      order by b.category_id, b.starts_on desc
    )
    select c.id as category_id, c.default_key, c.name, budget.amount as budget,
      coalesce((
        select sum(em.amount - em.refunded)
        from finance.expense_months em
        join finance.expenses e on e.id = em.expense_id
        where em.house_id = ${house.id}
          and em.month = ${firstDay}::date
          and em.deleted_at is null
          and e.deleted_at is null
          and e.category_id = c.id
      ), 0) as spent
    from budget
    join finance.categories c on c.id = budget.category_id and c.house_id = ${house.id}
    where budget.amount is not null
      and c.deleted_at is null`.execute(tx);

  let adults: string[] | null = null;
  for (const row of rows) {
    const budget = toAgorot(row.budget);
    const spent = toAgorot(row.spent);
    const reached = thresholdsReached(spent, budget);
    if (reached.length === 0) continue;

    const claimed = await sql<{ threshold: number }>`
      insert into finance.budget_alerts_sent (house_id, category_id, month, threshold)
      select ${house.id}, ${row.category_id}, ${firstDay}::date, threshold
      from unnest(${reached}::smallint[]) as threshold
      on conflict (house_id, category_id, month, threshold) do nothing
      returning threshold`.execute(tx);
    const threshold = alertToSend(claimed.rows.map((each) => each.threshold as BudgetThreshold));
    if (threshold === null) continue;

    adults ??= await listAdults(tx, house.id);
    await enqueue(tx, {
      houseId: house.id,
      recipients: adults,
      // Null: the adult whose change crossed the line gets it too (AC-2.5).
      actorMemberId: null,
      type: "budget_alert",
      params: {
        threshold,
        category: row.name !== null ? { name: row.name } : { key: row.default_key },
        percent: budgetPercent(spent, budget),
        spent,
        budget,
      },
      link: `/money?month=${month}`,
    });
  }
}
