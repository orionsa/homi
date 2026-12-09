/**
 * A month of example money for Test House A (spec 003, research R16), so the
 * preview can be tested without typing a month in. All amounts are made up.
 *
 * "Last month" (L) and "this month" (T) are worked out from today in Israel
 * time, so the data always sits around the current month:
 *
 * - 15 expenses: 8 last month, 6 this month, 1 next month (the future);
 *   4 of them nice-to-have; "for whom" on two.
 * - Mortgage: fixed, monthly, ₪4,200.00 on the 10th, from L-10. Last month's
 *   payment is paid (a real expense); this month's counts as "expected".
 * - Electricity: variable, every 2 months, spread over the 2 months before
 *   its payment, on the 15th from L-15. The payment due last month was a real
 *   ₪900.00 bill (₪450.00 in each of the two months before last month), so
 *   the bill's amount follows it from the next payment on: ₪900.00, an
 *   estimate of ₪450.00 in L and in T.
 * - Income: Admin A ₪12,000.00 and Adult A ₪9,500.00 a month, child
 *   allowance ₪173.00 for the household; entries for L and T.
 * - A refund of ₪600.00 on last month's ₪2,450.00 flight (received this
 *   month, so it lowers last month).
 * - The tag "Greece 2026" on the flight, the hotel and the ferry.
 *
 * The totals this gives, worked out by hand (checked against the money
 * screen in tests/integration/finance-summary.test.ts, "SC-002"):
 *
 * | | Last month (L) | This month (T) |
 * | --- | --- | --- |
 * | Income | ₪21,673.00 | ₪21,673.00 |
 * | Expenses | ₪9,106.95 (₪450.00 estimated) | ₪7,486.90 (₪4,200.00 expected, ₪450.00 estimated) |
 * | What's left | ₪12,566.05 | ₪14,186.10 |
 * | Must / nice-to-have | ₪6,791.05 / ₪2,315.90 | ₪5,442.40 / ₪2,044.50 |
 *
 * By category, last month: Housing ₪4,200.00, Leisure ₪1,850.00, Kids and
 * education ₪900.00, Supermarket ₪771.05, Bills ₪450.00, Car ₪350.00,
 * Clothes ₪279.90, Food out ₪186.00, Health ₪120.00. This month: Housing
 * ₪4,200.00, Leisure ₪1,800.00, Supermarket ₪512.40, Bills ₪450.00, Home
 * maintenance ₪230.00, Gifts ₪150.00, Food out ₪94.50, Car ₪50.00.
 *
 * Running the seed again rebuilds exactly this (same ids): the seeded money
 * rows, and anything hanging off the seeded bills and incomes (payments and
 * income entries added while testing), are removed first, with the
 * database's triggers off for that step only. Money the testers added by
 * hand that isn't linked to a seeded bill or income stays.
 */
import { createHash } from "node:crypto";

import type postgres from "postgres";

import { addMonths, firstDayOf, monthOf, todayIn } from "../src/lib/months.ts";

export type SeedMoneyMembers = { adminId: string; adultId: string; kidId: string };

/** A fixed id per house and name, so running the seed again updates the same rows. */
export function seedMoneyId(houseId: string, name: string): string {
  const hex = createHash("md5").update(`${houseId}:money:${name}`).digest("hex");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `4${hex.slice(13, 16)}`,
    `8${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join("-");
}

type Expense = {
  key: string;
  month: "L" | "T" | "N";
  day: number;
  category: string;
  amount: number;
  isMust?: boolean;
  by: "admin" | "adult";
  method?: string;
  description: string;
  forKid?: boolean;
  greece?: boolean;
};

/** The day-to-day expenses (amounts in agorot). */
const EXPENSES: Expense[] = [
  {
    key: "l-super-1",
    month: "L",
    day: 3,
    category: "supermarket",
    amount: 45230,
    by: "admin",
    method: "credit_card",
    description: "Weekly shop",
  },
  {
    key: "l-super-2",
    month: "L",
    day: 12,
    category: "supermarket",
    amount: 31875,
    by: "adult",
    description: "Groceries",
  },
  {
    key: "l-pizza",
    month: "L",
    day: 14,
    category: "food_out",
    amount: 18600,
    isMust: false,
    by: "adult",
    method: "cash",
    description: "Pizza night",
  },
  {
    key: "l-fuel",
    month: "L",
    day: 8,
    category: "car",
    amount: 35000,
    by: "admin",
    method: "credit_card",
    description: "Fuel",
  },
  {
    key: "l-pharmacy",
    month: "L",
    day: 20,
    category: "health",
    amount: 12000,
    by: "adult",
    description: "Pharmacy",
    forKid: true,
  },
  {
    key: "l-flight",
    month: "L",
    day: 5,
    category: "leisure",
    amount: 245000,
    isMust: false,
    by: "admin",
    method: "credit_card",
    description: "Flight to Athens",
    greece: true,
  },
  {
    key: "l-shoes",
    month: "L",
    day: 22,
    category: "clothes",
    amount: 27990,
    isMust: false,
    by: "adult",
    description: "Shoes",
    forKid: true,
  },
  {
    key: "l-club",
    month: "L",
    day: 1,
    category: "kids_education",
    amount: 90000,
    by: "admin",
    method: "bank_transfer",
    description: "Afternoon club",
  },
  {
    key: "t-super",
    month: "T",
    day: 2,
    category: "supermarket",
    amount: 51240,
    by: "admin",
    method: "credit_card",
    description: "Weekly shop",
  },
  {
    key: "t-falafel",
    month: "T",
    day: 3,
    category: "food_out",
    amount: 9450,
    isMust: false,
    by: "adult",
    method: "cash",
    description: "Falafel",
  },
  {
    key: "t-parking",
    month: "T",
    day: 1,
    category: "car",
    amount: 5000,
    by: "admin",
    description: "Parking",
  },
  {
    key: "t-plumber",
    month: "T",
    day: 4,
    category: "home_maintenance",
    amount: 23000,
    by: "adult",
    method: "bank_transfer",
    description: "Plumber",
  },
  {
    key: "t-hotel",
    month: "T",
    day: 2,
    category: "leisure",
    amount: 180000,
    isMust: false,
    by: "admin",
    method: "credit_card",
    description: "Hotel in Naxos",
    greece: true,
  },
  {
    key: "t-gift",
    month: "T",
    day: 1,
    category: "gifts_events",
    amount: 15000,
    isMust: false,
    by: "adult",
    description: "Birthday present",
  },
  {
    key: "n-ferry",
    month: "N",
    day: 10,
    category: "leisure",
    amount: 32000,
    isMust: false,
    by: "admin",
    method: "credit_card",
    description: "Ferry tickets",
    greece: true,
  },
];

const INCOMES = [
  { key: "income-admin", name: "Salary share", owner: "admin", amount: 1200000 },
  { key: "income-adult", name: "Salary share", owner: "adult", amount: 950000 },
  { key: "income-allowance", name: "Child allowance", owner: null, amount: 17300 },
] as const;

const day = (month: string, dayOfMonth: number) =>
  `${month}-${String(dayOfMonth).padStart(2, "0")}`;

/**
 * Writes (or rewrites) the example money of one house, inside the seed's
 * transaction. `today` is the house's today ("YYYY-MM-DD"); by default today
 * in Israel.
 */
export async function seedMoney(
  tx: postgres.TransactionSql,
  houseId: string,
  members: SeedMoneyMembers,
  today: string = todayIn("Asia/Jerusalem"),
): Promise<void> {
  const id = (name: string) => seedMoneyId(houseId, name);
  const T = monthOf(today);
  const L = addMonths(T, -1);
  const months = { L, T, N: addMonths(T, 1) };
  const person = (who: "admin" | "adult") => (who === "admin" ? members.adminId : members.adultId);

  const categories = await tx<{ id: string; default_key: string }[]>`
    select id, default_key from finance.categories
    where house_id = ${houseId} and default_key is not null and deleted_at is null`;
  const category = (key: string) => {
    const found = categories.find((row) => row.default_key === key);
    if (!found) throw new Error(`The house has no "${key}" category; seed the categories first.`);
    return found.id;
  };

  const mortgage = id("bill-mortgage");
  const electricity = id("bill-electricity");
  const billIds = [mortgage, electricity];
  const incomeIds = INCOMES.map((income) => id(income.key));
  const greece = id("tag-greece");
  const seededExpenses = [
    ...EXPENSES.map((expense) => id(`expense-${expense.key}`)),
    id("expense-mortgage-paid"),
    id("expense-electricity-paid"),
  ];

  // 1. Remove what an earlier run (and testing on its bills and incomes) left.
  await tx`set local session_replication_role = replica`;
  const linked = await tx<{ id: string }[]>`
    select e.id from finance.expenses e
    where e.house_id = ${houseId}
      and (e.id = any(${seededExpenses}::uuid[])
        or e.source_id in (
          select p.id from finance.recurring_periods p
          where p.recurring_expense_id = any(${billIds}::uuid[])))`;
  const expenseIds = linked.map((row) => row.id);
  await tx`delete from finance.expense_tags where expense_id = any(${expenseIds}::uuid[]) or tag_id = ${greece}`;
  await tx`delete from finance.expense_for_whom where expense_id = any(${expenseIds}::uuid[])`;
  await tx`delete from finance.refunds where expense_id = any(${expenseIds}::uuid[])`;
  await tx`delete from finance.expense_months where expense_id = any(${expenseIds}::uuid[])`;
  await tx`delete from finance.recurring_periods where recurring_expense_id = any(${billIds}::uuid[])`;
  await tx`delete from finance.expenses where id = any(${expenseIds}::uuid[])`;
  await tx`delete from finance.recurring_expense_versions where recurring_expense_id = any(${billIds}::uuid[])`;
  await tx`delete from finance.recurring_expenses where id = any(${billIds}::uuid[])`;
  await tx`delete from finance.income_entries where income_id = any(${incomeIds}::uuid[])`;
  await tx`delete from finance.income_versions where income_id = any(${incomeIds}::uuid[])`;
  await tx`delete from finance.incomes where id = any(${incomeIds}::uuid[])`;
  await tx`delete from finance.tags where id = ${greece}`;
  await tx`set local session_replication_role = origin`;

  // 2. Write it all again, the way the finance module writes it: every
  // expense with its month rows (checked at commit, research R3).
  await tx`
    insert into finance.tags (id, house_id, name) values (${greece}, ${houseId}, 'Greece 2026')`;

  for (const expense of EXPENSES) {
    const expenseId = id(`expense-${expense.key}`);
    const month = months[expense.month];
    await tx`
      insert into finance.expenses
        (id, house_id, amount, category_id, is_must, paid_on, paid_by, payment_method, description)
      values (${expenseId}, ${houseId}, ${expense.amount}, ${category(expense.category)},
              ${expense.isMust ?? true}, ${day(month, expense.day)}, ${person(expense.by)},
              ${expense.method ?? null}, ${expense.description})`;
    await tx`
      insert into finance.expense_months (id, house_id, expense_id, month, amount)
      values (${id(`month-${expense.key}`)}, ${houseId}, ${expenseId}, ${firstDayOf(month)}, ${expense.amount})`;
    if (expense.forKid) {
      await tx`
        insert into finance.expense_for_whom (id, house_id, expense_id, member_id)
        values (${id(`for-${expense.key}`)}, ${houseId}, ${expenseId}, ${members.kidId})`;
    }
    if (expense.greece) {
      await tx`
        insert into finance.expense_tags (id, house_id, expense_id, tag_id)
        values (${id(`tag-${expense.key}`)}, ${houseId}, ${expenseId}, ${greece})`;
    }
  }

  // The flight's refund: ₪600.00 of ₪2,450.00, all in its one month.
  await tx`
    insert into finance.refunds (id, house_id, expense_id, amount, received_on, description)
    values (${id("refund-flight")}, ${houseId}, ${id("expense-l-flight")}, 60000,
            ${day(T, 2)}, 'One seat cancelled')`;
  await tx`
    update finance.expense_months set refunded = 60000 where id = ${id("month-l-flight")}`;

  // The mortgage: fixed, monthly, paid last month.
  await tx`
    insert into finance.recurring_expenses
      (id, house_id, name, frequency, counting, is_fixed, first_due_on)
    values (${mortgage}, ${houseId}, 'Mortgage', 'monthly', 'paid_month', true, ${day(L, 10)})`;
  await tx`
    insert into finance.recurring_expense_versions
      (id, house_id, recurring_expense_id, effective_from, amount, category_id, is_must, payer_id, payment_method)
    values (${id("version-mortgage")}, ${houseId}, ${mortgage}, ${firstDayOf(L)}, 420000,
            ${category("housing")}, true, ${members.adminId}, 'bank_transfer')`;
  const mortgagePaid = id("expense-mortgage-paid");
  const mortgagePeriod = id("period-mortgage-l");
  await tx`
    insert into finance.expenses
      (id, house_id, amount, category_id, is_must, paid_on, paid_by, payment_method, description, source, source_id)
    values (${mortgagePaid}, ${houseId}, 420000, ${category("housing")}, true, ${day(L, 10)},
            ${members.adminId}, 'bank_transfer', 'Mortgage', 'recurring', ${mortgagePeriod})`;
  await tx`
    insert into finance.expense_months (id, house_id, expense_id, month, amount)
    values (${id("month-mortgage-paid")}, ${houseId}, ${mortgagePaid}, ${firstDayOf(L)}, 420000)`;
  await tx`
    insert into finance.recurring_periods (id, house_id, recurring_expense_id, due_month, status, expense_id)
    values (${mortgagePeriod}, ${houseId}, ${mortgage}, ${firstDayOf(L)}, 'confirmed', ${mortgagePaid})`;

  // Electricity: variable, every 2 months, spread "before"; the payment due
  // last month was a real ₪900.00 bill for the two months before it.
  await tx`
    insert into finance.recurring_expenses
      (id, house_id, name, frequency, counting, spread_side, is_fixed, first_due_on)
    values (${electricity}, ${houseId}, 'Electricity', 'bimonthly', 'spread', 'before', false, ${day(L, 15)})`;
  await tx`
    insert into finance.recurring_expense_versions
      (id, house_id, recurring_expense_id, effective_from, amount, category_id, is_must, payer_id, payment_method)
    values (${id("version-electricity")}, ${houseId}, ${electricity}, ${firstDayOf(L)}, 84000,
            ${category("bills")}, true, ${members.adultId}, 'credit_card'),
           (${id("version-electricity-real")}, ${houseId}, ${electricity}, ${firstDayOf(addMonths(L, 2))}, 90000,
            ${category("bills")}, true, ${members.adultId}, 'credit_card')`;
  const electricityPaid = id("expense-electricity-paid");
  const electricityPeriod = id("period-electricity-l");
  await tx`
    insert into finance.expenses
      (id, house_id, amount, category_id, is_must, paid_on, paid_by, payment_method, description,
       source, source_id, covers_from, covers_months)
    values (${electricityPaid}, ${houseId}, 90000, ${category("bills")}, true, ${day(L, 15)},
            ${members.adultId}, 'credit_card', 'Electricity', 'recurring', ${electricityPeriod},
            ${firstDayOf(addMonths(L, -2))}, 2)`;
  await tx`
    insert into finance.expense_months (id, house_id, expense_id, month, amount)
    values (${id("month-electricity-1")}, ${houseId}, ${electricityPaid}, ${firstDayOf(addMonths(L, -2))}, 45000),
           (${id("month-electricity-2")}, ${houseId}, ${electricityPaid}, ${firstDayOf(addMonths(L, -1))}, 45000)`;
  await tx`
    insert into finance.recurring_periods (id, house_id, recurring_expense_id, due_month, status, expense_id)
    values (${electricityPeriod}, ${houseId}, ${electricity}, ${firstDayOf(L)}, 'confirmed', ${electricityPaid})`;

  // Income: two contributions and the household's child allowance, from last month.
  for (const income of INCOMES) {
    const incomeId = id(income.key);
    const owner = income.owner === null ? null : person(income.owner);
    await tx`
      insert into finance.incomes (id, house_id, name, member_id, starts_month)
      values (${incomeId}, ${houseId}, ${income.name}, ${owner}, ${firstDayOf(L)})`;
    await tx`
      insert into finance.income_versions (id, house_id, income_id, effective_month, amount)
      values (${id(`${income.key}-version`)}, ${houseId}, ${incomeId}, ${firstDayOf(L)}, ${income.amount})`;
    for (const month of [L, T]) {
      await tx`
        insert into finance.income_entries
          (id, house_id, source, income_id, member_id, month, received_on, amount)
        values (${id(`${income.key}-${month === L ? "l" : "t"}`)}, ${houseId}, 'recurring', ${incomeId},
                ${owner}, ${firstDayOf(month)}, ${firstDayOf(month)}, ${income.amount})`;
    }
  }
}
