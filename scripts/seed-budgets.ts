/**
 * Budgets and a year of history for Test House A (spec 009, research R12),
 * so the dashboard, the category pages and the year view have something to
 * show on the preview. All amounts and names are made up. Runs after the
 * money seed (seed-money.ts) and the shopping seed (seed-shopping.ts), whose
 * last month (L) and this month (T) it adds to.
 *
 * - Budgets, from 13 months before this month:
 *   - Supermarket ₪600.00: this month's ₪512.40 is past 80% (the warning tone);
 *   - Food out ₪800.00, changed to ₪1,000.00 three months ago; this month's
 *     "Family dinner" (₪1,050.00) takes it over 100%;
 *   - Bills ₪1,000.00: this month's ₪450.00 is the electricity estimate;
 *   - Subscriptions ₪120.00, a category the seed hides.
 * - Bills: "Car insurance", yearly, ₪3,600.00 due in two months; "Water",
 *   every 2 months, about ₪240.00, due next month.
 * - History: for each of the 12 months before last month, two supermarket
 *   shops (at Shufersal and Rami Levy, the shopping seed's stores, which have
 *   trips last month and this month), food out, fuel, the mortgage, and two
 *   salaries as one-off income; Food out comes to ₪860.00 every third month,
 *   over its ₪800.00 budget 6, 9 and 12 months back (3 months back the
 *   budget is already ₪1,000.00).
 * - A ₪640.00 winter coat bought in the latest February before last month,
 *   ₪200.00 of it refunded in the April after.
 * - Tags: "Home office" (active) on three expenses, and "Birthday 2025"
 *   (archived) on one; "Greece 2026" comes from the money seed.
 *
 * House B gets none of this. Running the seed again rebuilds exactly this
 * (same ids): the seeded rows are removed first, with the database's triggers
 * off for that step only, as the money seed does. A budget the testers set
 * for one of the seeded categories in one of the seeded months is replaced.
 */
import { createHash } from "node:crypto";

import type postgres from "postgres";

import { addMonths, firstDayOf, monthOf, todayIn } from "../src/lib/months.ts";

export type SeedBudgetsMembers = { adminId: string; adultId: string };

/** A fixed id per house and name, so running the seed again updates the same rows. */
export function seedBudgetsId(houseId: string, name: string): string {
  const hex = createHash("md5").update(`${houseId}:budgets:${name}`).digest("hex");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `4${hex.slice(13, 16)}`,
    `8${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join("-");
}

/** The budget rows: category, months before this month it starts, amount in agorot. */
const BUDGETS = [
  { category: "supermarket", from: 13, amount: 60000 },
  { category: "food_out", from: 13, amount: 80000 },
  { category: "food_out", from: 3, amount: 100000 },
  { category: "bills", from: 13, amount: 100000 },
  { category: "subscriptions", from: 13, amount: 12000 },
] as const;

/** The 12 history months are 2 to 13 months before this month. */
const HISTORY = Array.from({ length: 12 }, (_, index) => index + 2);

type Expense = {
  key: string;
  month: string;
  day: number;
  category: string;
  amount: number;
  isMust: boolean;
  by: "admin" | "adult";
  description: string;
  store?: "Shufersal" | "Rami Levy";
  tag?: "home-office" | "birthday";
};

/** A history month's expenses; `back` is how many months before this month. */
function monthExpenses(month: string, back: number): Expense[] {
  const expenses: Expense[] = [
    {
      key: `h${back}-super-1`,
      month,
      day: 4,
      category: "supermarket",
      amount: 41000 + 1500 * (back % 4),
      isMust: true,
      by: "admin",
      description: "Weekly shop",
      store: "Shufersal",
    },
    {
      key: `h${back}-super-2`,
      month,
      day: 18,
      category: "supermarket",
      amount: 15500 + 1100 * (back % 3),
      isMust: true,
      by: "adult",
      description: "Groceries",
      store: "Rami Levy",
    },
    {
      key: `h${back}-food-out`,
      month,
      day: 12,
      category: "food_out",
      // ₪860.00 every third month: over the ₪800.00 budget 6, 9 and 12 months back.
      amount: back % 3 === 0 ? 86000 : 52000 + 2000 * (back % 5),
      isMust: false,
      by: "adult",
      description: "Eating out",
    },
    {
      key: `h${back}-fuel`,
      month,
      day: 9,
      category: "car",
      amount: 32000,
      isMust: true,
      by: "admin",
      description: "Fuel",
    },
    {
      key: `h${back}-mortgage`,
      month,
      day: 10,
      category: "housing",
      amount: 420000,
      isMust: true,
      by: "admin",
      description: "Mortgage",
    },
  ];
  if (back <= 4) {
    expenses.push({
      key: `h${back}-desk`,
      month,
      day: 21,
      category: "home_maintenance",
      amount: 35000 + 10000 * (4 - back),
      isMust: false,
      by: "adult",
      description: back === 4 ? "Desk" : back === 3 ? "Chair" : "Lamp",
      tag: "home-office",
    });
  }
  if (back === 7) {
    expenses.push({
      key: `h${back}-party`,
      month,
      day: 15,
      category: "gifts_events",
      amount: 120000,
      isMust: false,
      by: "admin",
      description: "Birthday party",
      tag: "birthday",
    });
  }
  return expenses;
}

const SALARIES = [
  { key: "admin", amount: 1150000 },
  { key: "adult", amount: 920000 },
] as const;

const day = (month: string, dayOfMonth: number) =>
  `${month}-${String(dayOfMonth).padStart(2, "0")}`;

/** The latest February at least 2 months before `T` ("YYYY-MM"). */
export function latestFebruary(T: string): string {
  let month = addMonths(T, -2);
  while (!month.endsWith("-02")) month = addMonths(month, -1);
  return month;
}

/**
 * Writes (or rewrites) House A's budgets and history, inside the seed's
 * transaction. `today` is the house's today ("YYYY-MM-DD"); by default today
 * in Israel.
 */
export async function seedBudgets(
  tx: postgres.TransactionSql,
  houseId: string,
  members: SeedBudgetsMembers,
  today: string = todayIn("Asia/Jerusalem"),
): Promise<void> {
  const id = (name: string) => seedBudgetsId(houseId, name);
  const T = monthOf(today);
  const person = (who: "admin" | "adult") => (who === "admin" ? members.adminId : members.adultId);

  const categories = await tx<{ id: string; default_key: string }[]>`
    select id, default_key from finance.categories
    where house_id = ${houseId} and default_key is not null and deleted_at is null`;
  const category = (key: string) => {
    const found = categories.find((row) => row.default_key === key);
    if (!found) throw new Error(`The house has no "${key}" category; seed the categories first.`);
    return found.id;
  };
  const stores = await tx<{ id: string; name: string }[]>`
    select id, name from finance.stores
    where house_id = ${houseId} and name in ('Shufersal', 'Rami Levy') and deleted_at is null`;
  // The shopping seed's stores; if the testers renamed one, those shops have no store.
  const store = (name: string) => stores.find((row) => row.name === name)?.id ?? null;

  const february = latestFebruary(T);
  const coatRefundedOn = day(addMonths(february, 2), 1);
  const expenses: Expense[] = [
    ...HISTORY.flatMap((back) => monthExpenses(addMonths(T, -back), back)),
    {
      key: "coat",
      month: february,
      day: 6,
      category: "clothes",
      amount: 64000,
      isMust: true,
      by: "adult",
      description: "Winter coat",
    },
    {
      key: "t-dinner",
      month: T,
      day: 1,
      category: "food_out",
      amount: 105000,
      isMust: false,
      by: "admin",
      description: "Family dinner",
    },
  ];
  const expenseIds = expenses.map((expense) => id(`expense-${expense.key}`));
  const bills = { insurance: id("bill-car-insurance"), water: id("bill-water") };
  const billIds = Object.values(bills);
  const tags = { "home-office": id("tag-home-office"), birthday: id("tag-birthday") };
  const tagIds = Object.values(tags);
  const incomeEntryIds = HISTORY.flatMap((back) =>
    SALARIES.map((salary) => id(`income-h${back}-${salary.key}`)),
  );
  const budgets = BUDGETS.map((budget) => ({
    ...budget,
    id: id(`budget-${budget.category}-${budget.from}`),
    month: addMonths(T, -budget.from),
  }));

  // 1. Remove what an earlier run (and testing on the seeded bills) left.
  await tx`set local session_replication_role = replica`;
  const linked = await tx<{ id: string }[]>`
    select e.id from finance.expenses e
    where e.house_id = ${houseId}
      and (e.id = any(${expenseIds}::uuid[])
        or e.source_id in (
          select p.id from finance.recurring_periods p
          where p.recurring_expense_id = any(${billIds}::uuid[])))`;
  const removed = linked.map((row) => row.id);
  await tx`delete from finance.expense_tags where expense_id = any(${removed}::uuid[]) or tag_id = any(${tagIds}::uuid[])`;
  await tx`delete from finance.expense_for_whom where expense_id = any(${removed}::uuid[])`;
  await tx`delete from finance.refunds where expense_id = any(${removed}::uuid[])`;
  await tx`delete from finance.expense_months where expense_id = any(${removed}::uuid[])`;
  await tx`delete from finance.recurring_periods where recurring_expense_id = any(${billIds}::uuid[])`;
  await tx`delete from finance.expenses where id = any(${removed}::uuid[])`;
  await tx`delete from finance.recurring_expense_versions where recurring_expense_id = any(${billIds}::uuid[])`;
  await tx`delete from finance.recurring_expenses where id = any(${billIds}::uuid[])`;
  await tx`delete from finance.income_entries where id = any(${incomeEntryIds}::uuid[])`;
  await tx`delete from finance.tags where id = any(${tagIds}::uuid[])`;
  for (const budget of budgets) {
    await tx`
      delete from finance.budgets
      where house_id = ${houseId}
        and (id = ${budget.id}
          or (category_id = ${category(budget.category)} and starts_on = ${firstDayOf(budget.month)}))`;
  }
  await tx`set local session_replication_role = origin`;

  // 2. Write it all again, the way the finance module writes it: every
  // expense with its month rows (checked at commit).
  await tx`update finance.categories set hidden = true where id = ${category("subscriptions")}`;
  for (const budget of budgets) {
    await tx`
      insert into finance.budgets (id, house_id, category_id, starts_on, amount)
      values (${budget.id}, ${houseId}, ${category(budget.category)}, ${firstDayOf(budget.month)},
              ${budget.amount})`;
  }

  // A tag of the same name the testers made would clash with the seeded one
  // (names are unique in a house): it gets " (yours)" after its name.
  await tx`
    update finance.tags set name = name || ' (yours)'
    where house_id = ${houseId} and deleted_at is null and not (id = any(${tagIds}::uuid[]))
      and lower(name) in ('home office', 'birthday 2025')`;
  await tx`
    insert into finance.tags (id, house_id, name, archived_at)
    values (${tags["home-office"]}, ${houseId}, 'Home office', null),
           (${tags.birthday}, ${houseId}, 'Birthday 2025', now())`;

  for (const expense of expenses) {
    const expenseId = id(`expense-${expense.key}`);
    await tx`
      insert into finance.expenses
        (id, house_id, amount, category_id, is_must, paid_on, paid_by, description, store_id)
      values (${expenseId}, ${houseId}, ${expense.amount}, ${category(expense.category)},
              ${expense.isMust}, ${day(expense.month, expense.day)}, ${person(expense.by)},
              ${expense.description}, ${expense.store ? store(expense.store) : null})`;
    await tx`
      insert into finance.expense_months (id, house_id, expense_id, month, amount)
      values (${id(`month-${expense.key}`)}, ${houseId}, ${expenseId},
              ${firstDayOf(expense.month)}, ${expense.amount})`;
    if (expense.tag) {
      await tx`
        insert into finance.expense_tags (id, house_id, expense_id, tag_id)
        values (${id(`tag-${expense.key}`)}, ${houseId}, ${expenseId}, ${tags[expense.tag]})`;
    }
  }

  // The coat's refund: ₪200.00 of ₪640.00, received two months later, so it
  // lowers February.
  await tx`
    insert into finance.refunds (id, house_id, expense_id, amount, received_on, description)
    values (${id("refund-coat")}, ${houseId}, ${id("expense-coat")}, 20000, ${coatRefundedOn},
            'Returned the scarf')`;
  await tx`update finance.expense_months set refunded = 20000 where id = ${id("month-coat")}`;

  // Car insurance: fixed, yearly, due in two months. Water: variable, every
  // 2 months, due next month.
  const insuranceDue = addMonths(T, 2);
  const waterDue = addMonths(T, 1);
  await tx`
    insert into finance.recurring_expenses
      (id, house_id, name, frequency, counting, is_fixed, first_due_on)
    values (${bills.insurance}, ${houseId}, 'Car insurance', 'yearly', 'paid_month', true, ${day(insuranceDue, 20)}),
           (${bills.water}, ${houseId}, 'Water', 'bimonthly', 'paid_month', false, ${day(waterDue, 12)})`;
  await tx`
    insert into finance.recurring_expense_versions
      (id, house_id, recurring_expense_id, effective_from, amount, category_id, is_must, payer_id, payment_method)
    values (${id("version-car-insurance")}, ${houseId}, ${bills.insurance}, ${firstDayOf(insuranceDue)},
            360000, ${category("car")}, true, ${members.adminId}, 'credit_card'),
           (${id("version-water")}, ${houseId}, ${bills.water}, ${firstDayOf(waterDue)},
            24000, ${category("bills")}, true, ${members.adultId}, 'bank_transfer')`;

  // Income: the two salaries as one-off entries in each history month (the
  // money seed's monthly incomes start last month).
  for (const back of HISTORY) {
    const month = addMonths(T, -back);
    for (const salary of SALARIES) {
      await tx`
        insert into finance.income_entries
          (id, house_id, source, member_id, month, received_on, amount, description)
        values (${id(`income-h${back}-${salary.key}`)}, ${houseId}, 'one_off', ${person(salary.key)},
                ${firstDayOf(month)}, ${day(month, 1)}, ${salary.amount}, 'Salary')`;
    }
  }
}
