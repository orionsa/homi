import { randomUUID } from "node:crypto";

import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withUserTransaction, type SignedInUser, type Transaction } from "@/lib/db/transaction";
import { addMonths, monthOf, todayIn } from "@/lib/months";
import * as finance from "@/modules/finance";
import { FinanceError } from "@/modules/finance";
import { getCurrentMember } from "@/modules/identity";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 003, T025 (SC-005, SC-006; AC-9.1–9.4): every finance command and
// query, tried as an admin and an adult of the house (all succeed, AC-9.3),
// as a member of another house (nothing found, nothing changed, AC-9.1), and
// as a newcomer and a removed member (all refused, AC-9.2). Then the audit
// log: every change is there with who made it (AC-9.4).

const fixtures = new Fixtures();
let house: TestMember & { categories: Record<string, string> };
let admin: TestMember;
let adult: TestMember;
let otherHouse: TestMember & { categories: Record<string, string> };
let removed: TestMember;
let newcomer: SignedInUser;

const T = monthOf(todayIn("Asia/Jerusalem"));
const as = <R>(user: SignedInUser, step: (tx: Transaction) => Promise<R>) =>
  withUserTransaction(user, step, fixtures.db);

/** One of everything in a house, made by `by`: the ids every check uses. */
type Records = {
  expense: string;
  refund: string;
  bill: string;
  income: string;
  entry: string;
  tag: string;
  store: string;
  category: string;
  imported: string;
};

/** The first colour none of the caller's categories has (decision #91: a colour each). */
async function freeColour(tx: Transaction): Promise<number> {
  const used = (await finance.listCategories(tx, { includeHidden: true })).map((c) => c.color);
  return [...Array(24).keys()].map((n) => n + 1).find((n) => !used.includes(n)) ?? 24;
}

async function recordsIn(
  by: TestMember & { categories?: Record<string, string> },
  categories: Record<string, string>,
): Promise<Records> {
  return as(by.user, async (tx) => {
    const tag = await finance.createTag(tx, `Tag ${Math.random()}`);
    const store = await finance.createStore(tx, `Store ${Math.random()}`);
    const category = await finance.createCategory(tx, {
      name: `Cat ${Math.random().toString().slice(2, 10)}`,
      emoji: "📦",
      color: await freeColour(tx),
    });
    const expense = await finance.createExpense(tx, {
      amount: 10000,
      categoryId: categories.supermarket!,
      tagIds: [tag],
      storeId: store,
    });
    const refund = await finance.addRefund(tx, expense, { amount: 100 });
    const bill = await finance.createBill(tx, {
      name: "Access bill",
      amount: 5000,
      categoryId: categories.bills!,
      frequency: "monthly",
      firstDueOn: `${addMonths(T, -1)}-01`,
      isFixed: true,
    });
    const income = await finance.createRecurringIncome(tx, {
      name: "Access income",
      amount: 1000,
      memberId: null,
      startsMonth: T,
    });
    const entry = await finance.addOneOffIncome(tx, { amount: 500, memberId: null });
    const imported = randomUUID();
    await finance.importMoney(tx, {
      id: imported,
      spreadsheet: { fileId: "made-up-spreadsheet-id-0002", name: "Access import" },
      month: addMonths(T, -2),
      payerId: (await getCurrentMember(tx))!.member.id,
      newCategories: [],
      expenses: [
        { amount: 100, day: 1, category: { id: categories.car! }, isMust: true, description: "" },
      ],
      incomes: [],
      layouts: [],
      matches: [],
    });
    return { expense, refund, bill, income, entry, tag, store, category, imported };
  });
}

/** Every read, by name, against a house's records. */
const reads: Record<string, (tx: Transaction, r: Records) => Promise<unknown>> = {
  getExpense: (tx, r) => finance.getExpense(tx, r.expense),
  getRefund: (tx, r) => finance.getRefund(tx, r.refund),
  getBill: (tx, r) => finance.getBill(tx, r.bill),
  getBillPeriod: (tx, r) => finance.getBillPeriod(tx, r.bill, T),
  getIncomeEntry: (tx, r) => finance.getIncomeEntry(tx, r.entry),
  getRecurringIncome: (tx, r) => finance.getRecurringIncome(tx, r.income),
  getTagSummary: (tx, r) => finance.getTagSummary(tx, r.tag),
  isCategoryInUse: (tx, r) => finance.isCategoryInUse(tx, r.category),
};

/** Every list, which for another house must never contain these records. */
const lists: Record<string, (tx: Transaction) => Promise<unknown>> = {
  listMonthExpenses: (tx) => finance.listMonthExpenses(tx, T),
  getMonthSummary: (tx) => finance.getMonthSummary(tx, T),
  listDeleted: (tx) => finance.listDeleted(tx),
  listBills: (tx) => finance.listBills(tx),
  listWaitingBills: (tx) => finance.listWaitingBills(tx),
  listBillsNeedingPayer: (tx) => finance.listBillsNeedingPayer(tx),
  listMonthIncome: (tx) => finance.listMonthIncome(tx, T),
  listRecurringIncome: (tx) => finance.listRecurringIncome(tx),
  listCategories: (tx) => finance.listCategories(tx, { includeHidden: true }),
  listStores: (tx) => finance.listStores(tx, { includeHidden: true }),
  searchTags: (tx) => finance.searchTags(tx),
  listTags: (tx) => finance.listTags(tx),
  // Spec 011, T003: every month at once, for the Google Sheets export.
  getMonthsForExport: (tx) => finance.getMonthsForExport(tx, { to: T }),
  // Spec 015, T007: what an import asks about its month, and its remembered answers.
  findImportRepeats: (tx) => finance.findImportRepeats(tx, T),
  listImports: (tx) => finance.listImports(tx),
  getImportAnswers: (tx) =>
    finance.getImportAnswers(tx, { titles: ["date"], names: [{ kind: "income", oldName: "a" }] }),
};

/**
 * Every change, in an order that works when run by an adult of the house
 * (each one valid after the ones before it).
 */
const changes: [
  string,
  (tx: Transaction, r: Records, me: string, cats: Record<string, string>) => Promise<unknown>,
][] = [
  [
    "updateExpense",
    (tx, r) => finance.updateExpense(tx, r.expense, { amount: 20000, description: "Changed" }),
  ],
  ["setExpenseTags", (tx, r) => finance.setExpenseTags(tx, r.expense, [r.tag])],
  ["updateRefund", (tx, r) => finance.updateRefund(tx, r.refund, { amount: 200 })],
  ["deleteRefund", (tx, r) => finance.deleteRefund(tx, r.refund)],
  ["restoreRefund", (tx, r) => finance.restoreRefund(tx, r.refund)],
  ["deleteExpense", (tx, r) => finance.deleteExpense(tx, r.expense)],
  ["restoreExpense", (tx, r) => finance.restoreExpense(tx, r.expense)],
  [
    "updateBill",
    (tx, r) =>
      finance.updateBill(tx, r.bill, { amount: 6000 }, { scope: "from-now-on", dueMonth: T }),
  ],
  ["skipBillPeriod", (tx, r) => finance.skipBillPeriod(tx, r.bill, T)],
  ["restoreBillPeriod", (tx, r) => finance.restoreBillPeriod(tx, r.bill, T)],
  ["confirmBillPeriod", (tx, r) => finance.confirmBillPeriod(tx, r.bill, addMonths(T, -1))],
  ["confirmPastBillPeriods", (tx, r) => finance.confirmPastBillPeriods(tx, r.bill)],
  ["deleteBill", (tx, r) => finance.deleteBill(tx, r.bill)],
  ["restoreBill", (tx, r) => finance.restoreBill(tx, r.bill)],
  [
    "updateRecurringIncome",
    (tx, r) => finance.updateRecurringIncome(tx, r.income, { name: "Renamed income" }),
  ],
  ["deleteRecurringIncome", (tx, r) => finance.deleteRecurringIncome(tx, r.income)],
  ["restoreRecurringIncome", (tx, r) => finance.restoreRecurringIncome(tx, r.income)],
  ["updateIncomeEntry", (tx, r) => finance.updateIncomeEntry(tx, r.entry, { amount: 600 })],
  ["deleteIncomeEntry", (tx, r) => finance.deleteIncomeEntry(tx, r.entry)],
  ["restoreIncomeEntry", (tx, r) => finance.restoreIncomeEntry(tx, r.entry)],
  ["renameTag", (tx, r) => finance.renameTag(tx, r.tag, `Renamed ${Math.random()}`)],
  ["archiveTag", (tx, r) => finance.archiveTag(tx, r.tag)],
  ["unarchiveTag", (tx, r) => finance.unarchiveTag(tx, r.tag)],
  ["renameStore", (tx, r) => finance.renameStore(tx, r.store, `Renamed ${Math.random()}`)],
  ["setStoreHidden", (tx, r) => finance.setStoreHidden(tx, r.store, true)],
  ["updateCategory", (tx, r) => finance.updateCategory(tx, r.category, { emoji: "🧺" })],
  ["setCategoryHidden", (tx, r) => finance.setCategoryHidden(tx, r.category, true)],
  ["deleteCategory", (tx, r) => finance.deleteCategory(tx, r.category)],
  ["restoreCategory", (tx, r) => finance.restoreCategory(tx, r.category)],
  // Spec 015, T013.
  ["undoImport", (tx, r) => finance.undoImport(tx, r.imported)],
  ["endIncomeOf", (tx, _r, me) => finance.endIncomeOf(tx, me)],
];

/** Changes that make something new; for another house they may only touch its own house. */
const creates: [string, (tx: Transaction, cats: Record<string, string>) => Promise<unknown>][] = [
  [
    "createExpense",
    (tx, cats) => finance.createExpense(tx, { amount: 100, categoryId: cats.car! }),
  ],
  [
    "createBill",
    (tx, cats) =>
      finance.createBill(tx, {
        name: "B",
        amount: 100,
        categoryId: cats.car!,
        frequency: "monthly",
        firstDueOn: `${T}-01`,
        isFixed: true,
      }),
  ],
  [
    "createRecurringIncome",
    (tx) =>
      finance.createRecurringIncome(tx, { name: "I", amount: 100, memberId: null, startsMonth: T }),
  ],
  ["addOneOffIncome", (tx) => finance.addOneOffIncome(tx, { amount: 100, memberId: null })],
  ["createTag", (tx) => finance.createTag(tx, `New tag ${Math.random()}`)],
  ["createStore", (tx) => finance.createStore(tx, `New store ${Math.random()}`)],
  [
    "createCategory",
    async (tx) =>
      finance.createCategory(tx, {
        name: `New ${Math.random().toString().slice(2, 8)}`,
        emoji: "🧪",
        color: await freeColour(tx),
      }),
  ],
  // Spec 015, T006: a past month from an old spreadsheet.
  [
    "importMoney",
    async (tx, cats) =>
      finance.importMoney(tx, {
        id: randomUUID(),
        spreadsheet: { fileId: "made-up-spreadsheet-id-0001", name: "Made up" },
        month: addMonths(T, -1),
        payerId: (await getCurrentMember(tx))?.member.id ?? randomUUID(),
        newCategories: [],
        expenses: [
          { amount: 100, day: 1, category: { id: cats.car! }, isMust: true, description: "" },
        ],
        incomes: [],
        layouts: [],
        matches: [],
      }),
  ],
  ["setUpHouseMoney", (tx) => finance.setUpHouseMoney(tx)],
];

/** A fingerprint of everything in a house's money, to prove nothing changed. */
async function fingerprint(houseId: string): Promise<string> {
  const { rows } = await sql<{ t: string }>`
    select string_agg(t, '|' order by t) as t from (
      select 'e' || id || amount || coalesce(description, '') || coalesce(deleted_at::text, '') as t from finance.expenses where house_id = ${houseId}
      union all select 'm' || id || amount || refunded || coalesce(deleted_at::text, '') from finance.expense_months where house_id = ${houseId}
      union all select 'r' || id || amount || coalesce(deleted_at::text, '') from finance.refunds where house_id = ${houseId}
      union all select 'b' || id || name || coalesce(deleted_at::text, '') from finance.recurring_expenses where house_id = ${houseId}
      union all select 'v' || id || amount from finance.recurring_expense_versions where house_id = ${houseId}
      union all select 'p' || id || status from finance.recurring_periods where house_id = ${houseId}
      union all select 'i' || id || name || coalesce(deleted_at::text, '') from finance.incomes where house_id = ${houseId}
      union all select 'n' || id || amount || coalesce(deleted_at::text, '') from finance.income_entries where house_id = ${houseId}
      union all select 't' || id || name || coalesce(archived_at::text, '') from finance.tags where house_id = ${houseId}
      union all select 's' || id || name || hidden from finance.stores where house_id = ${houseId}
      union all select 'c' || id || coalesce(name, '') || emoji || hidden || sort_order from finance.categories where house_id = ${houseId}
      union all select 'g' || id || month || coalesce(deleted_at::text, '') from finance.imports where house_id = ${houseId}
      union all select 'l' || id || titles || kind || columns from finance.import_layouts where house_id = ${houseId}
      union all select 'o' || id || kind || old_name || skip from finance.import_matches where house_id = ${houseId}
    ) everything`.execute(fixtures.db);
  return rows[0]?.t ?? "";
}

let records: Records;

beforeAll(async () => {
  requireSupabaseApi();
  house = await fixtures.moneyHouse("Access house");
  await sql`update identity.members set role = 'admin' where id = ${house.memberId}`.execute(
    fixtures.db,
  );
  admin = house;
  adult = await fixtures.memberWithLogin(house.houseId, "adult", "Access adult");
  otherHouse = await fixtures.moneyHouse("Other access house");
  removed = await fixtures.removedMemberWithLogin(house.houseId, "Removed from access");
  newcomer = await fixtures.loginWithoutHouse();
  records = await recordsIn(admin, house.categories);
});

afterAll(() => fixtures.cleanUp());

describe("who can do what with money", () => {
  it("003 AC-9.3 admins and adults can do every money action", async () => {
    for (const person of [adult, admin]) {
      const own = await recordsIn(person, house.categories);
      for (const [name, read] of Object.entries(reads)) {
        await expect(
          as(person.user, (tx) => read(tx, own)),
          name,
        ).resolves.toBeDefined();
      }
      for (const [name, list] of Object.entries(lists)) {
        await expect(as(person.user, list), name).resolves.toBeDefined();
      }
      for (const [name, change] of changes) {
        await expect(
          as(person.user, (tx) => change(tx, own, person.memberId, house.categories)).then(
            () => "ok",
          ),
          name,
        ).resolves.toBe("ok");
      }
      for (const [name, create] of creates) {
        await expect(
          as(person.user, (tx) => create(tx, house.categories)).then(() => "ok"),
          name,
        ).resolves.toBe("ok");
      }
    }
  });

  it("003 AC-9.1 no command or query reaches another house's money", async () => {
    const before = await fingerprint(house.houseId);
    for (const [name, read] of Object.entries(reads)) {
      await expect(
        as(otherHouse.user, (tx) => read(tx, records)),
        name,
      ).rejects.toEqual(new FinanceError("not-found"));
    }
    const ids = new Set(Object.values(records));
    for (const [name, list] of Object.entries(lists)) {
      const seen = JSON.stringify(await as(otherHouse.user, list));
      for (const id of ids) expect(seen.includes(id), `${name} shows ${id}`).toBe(false);
    }
    for (const [name, change] of changes) {
      // Everything aimed at the other house's records is refused, as not found or not valid…
      const result = await as(otherHouse.user, (tx) =>
        change(tx, records, admin.memberId, house.categories),
      ).then(
        () => "done",
        (error: unknown) => (error instanceof FinanceError ? error.code : String(error)),
      );
      if (name === "endIncomeOf") continue; // …except ending income, which only ever looks in one's own house.
      expect(["not-found", "invalid", "invalid-member"], `${name}: ${result}`).toContain(result);
    }
    for (const [name, create] of creates) {
      // Creating with the other house's category is refused; anything else lands in one's own house.
      await as(otherHouse.user, (tx) => create(tx, house.categories)).catch((error: unknown) => {
        expect(error, name).toBeInstanceOf(FinanceError);
      });
    }
    expect(await fingerprint(house.houseId)).toBe(before);
  });

  it("003 AC-9.2 newcomers and removed members are refused everything", async () => {
    const before = await fingerprint(house.houseId);
    const refused = new FinanceError("not-allowed");
    for (const user of [newcomer, removed.user]) {
      for (const [name, read] of Object.entries(reads)) {
        await expect(
          as(user, (tx) => read(tx, records)),
          name,
        ).rejects.toEqual(refused);
      }
      for (const [name, list] of Object.entries(lists)) {
        await expect(as(user, list), name).rejects.toEqual(refused);
      }
      for (const [name, change] of changes) {
        await expect(
          as(user, (tx) => change(tx, records, admin.memberId, house.categories)),
          name,
        ).rejects.toEqual(refused);
      }
      for (const [name, create] of creates) {
        await expect(
          as(user, (tx) => create(tx, house.categories)),
          name,
        ).rejects.toEqual(refused);
      }
      await expect(
        as(user, (tx) => finance.saveMoneyBasics(tx, { contributions: [], bills: [] })),
      ).rejects.toEqual(refused);
    }
    expect(await fingerprint(house.houseId)).toBe(before);
  });

  it("003 AC-9.4 every money change is in the audit log with its actor", async () => {
    const person = await fixtures.memberWithLogin(house.houseId, "adult", "Audited adult");
    const since = new Date();
    const own = await recordsIn(person, house.categories);
    for (const [, change] of changes) {
      await as(person.user, (tx) => change(tx, own, person.memberId, house.categories));
    }
    const { rows } = await sql<{ table_name: string; action: string; actors: string[] }>`
      select table_name, action, array_agg(distinct coalesce(actor_member_id::text, 'none')) as actors
      from platform.audit_log
      where house_id = ${house.houseId} and table_name like 'finance.%' and at >= ${since}
      group by table_name, action`.execute(fixtures.db);
    const seen = new Map(rows.map((row) => [`${row.table_name} ${row.action}`, row.actors]));
    // Each kind of record, created, changed, deleted and restored, by this person.
    for (const expected of [
      "finance.expenses insert",
      "finance.expenses update",
      "finance.expenses soft_delete",
      "finance.expenses restore",
      "finance.expense_months insert",
      "finance.refunds insert",
      "finance.refunds soft_delete",
      "finance.refunds restore",
      "finance.recurring_expenses insert",
      "finance.recurring_expenses soft_delete",
      "finance.recurring_expenses restore",
      "finance.recurring_expense_versions insert",
      "finance.recurring_periods insert",
      "finance.incomes insert",
      "finance.incomes update",
      "finance.incomes soft_delete",
      "finance.incomes restore",
      "finance.income_entries insert",
      "finance.income_entries soft_delete",
      "finance.income_entries restore",
      "finance.tags insert",
      "finance.tags update",
      "finance.expense_tags insert",
      "finance.stores insert",
      "finance.stores update",
      "finance.categories insert",
      "finance.categories update",
      "finance.categories soft_delete",
      "finance.categories restore",
    ]) {
      expect(seen.get(expected), expected).toEqual([person.memberId]);
    }
  });
});

// Spec 009, T018 (AC-8.1, AC-8.2): every finance function this spec added,
// tried by a member of another house, a newcomer and a removed member. Row
// level security on the two new tables is checked on its own in
// tests/integration/isolation.test.ts ("009 AC-8.1 …").

/** The house's budgets and alerts sent, to prove nothing changed. */
async function budgetFingerprint(houseId: string): Promise<string> {
  const { rows } = await sql<{ t: string }>`
    select string_agg(t, '|' order by t) as t from (
      select 'b' || id || starts_on || coalesce(amount::text, '') || coalesce(deleted_at::text, '') as t
        from finance.budgets where house_id = ${houseId}
      union all select 'a' || id || month || threshold || coalesce(deleted_at::text, '')
        from finance.budget_alerts_sent where house_id = ${houseId}
    ) everything`.execute(fixtures.db);
  return rows[0]?.t ?? "";
}

/** The spec's reads, for a house's category (and its tag, for the tag page). */
const dashboardReads: Record<
  string,
  (tx: Transaction, r: Records, category: string) => Promise<unknown>
> = {
  listBudgets: (tx) => finance.listBudgets(tx),
  getBudgetProgress: (tx) => finance.getBudgetProgress(tx, T),
  getDashboard: (tx) => finance.getDashboard(tx, T),
  getDashboardYear: (tx) => finance.getDashboard(tx, T, "year"),
  getYear: (tx) => finance.getYear(tx, Number(T.slice(0, 4))),
  getCategoryHistory: (tx, _r, category) => finance.getCategoryHistory(tx, category, T),
  getTagSummary: (tx, r) => finance.getTagSummary(tx, r.tag),
};

describe("who can see and change budgets and the dashboard (spec 009)", () => {
  let budgeted: string;

  beforeAll(async () => {
    budgeted = house.categories.supermarket!;
    await as(admin.user, (tx) => finance.setBudget(tx, { categoryId: budgeted, amount: 5000 }));
    // An alert already sent this month (the dashboard's alerts write these, T008).
    await sql`
      insert into finance.budget_alerts_sent (house_id, category_id, month, threshold)
      values (${house.houseId}, ${budgeted}, ${`${T}-01`}, 80)
      on conflict do nothing`.execute(fixtures.db);
  });

  it("009 AC-8.1 no one outside the house can read or change its budgets or alerts sent, through any finance function", async () => {
    const before = await budgetFingerprint(house.houseId);
    const tries = (category: string): Record<string, (tx: Transaction) => Promise<unknown>> => ({
      setBudget: (tx: Transaction) => finance.setBudget(tx, { categoryId: category, amount: 9000 }),
      removeBudget: (tx: Transaction) => finance.removeBudget(tx, { categoryId: category }),
    });

    // Another house: the category isn't found, and its lists never show this house's budget.
    for (const [name, change] of Object.entries(tries(budgeted))) {
      const result = await as(otherHouse.user, change).then(
        () => "done",
        (error: unknown) => (error instanceof FinanceError ? error.code : String(error)),
      );
      expect(result, name).toBe("not-found");
    }
    const theirs = JSON.stringify([
      await as(otherHouse.user, (tx) => finance.listBudgets(tx)),
      await as(otherHouse.user, (tx) => finance.getBudgetProgress(tx, T)),
    ]);
    expect(theirs.includes(budgeted)).toBe(false);
    await expect(
      as(otherHouse.user, (tx) => finance.getCategoryHistory(tx, budgeted, T)),
    ).rejects.toEqual(new FinanceError("not-found"));

    // A newcomer and a removed member: refused everything.
    const refused = new FinanceError("not-allowed");
    for (const user of [newcomer, removed.user]) {
      for (const [name, change] of Object.entries(tries(budgeted))) {
        await expect(as(user, change), name).rejects.toEqual(refused);
      }
      for (const [name, read] of Object.entries(dashboardReads)) {
        await expect(
          as(user, (tx) => read(tx, records, budgeted)),
          name,
        ).rejects.toEqual(refused);
      }
    }
    expect(await budgetFingerprint(house.houseId)).toBe(before);
  });

  it("009 AC-8.2 every dashboard, category, year and tag figure comes from the caller's house only", async () => {
    // The house's own adult sees its money…
    const own = await as(adult.user, (tx) => finance.getDashboard(tx, T));
    expect(own.summary.expenses).toBeGreaterThan(0);

    // …the other house sees none of it: no category, store, tag or record of this house.
    const ids = [...Object.values(records), ...Object.values(house.categories)];
    for (const [name, read] of Object.entries(dashboardReads)) {
      const result = await as(otherHouse.user, (tx) => read(tx, records, budgeted)).then(
        (value) => JSON.stringify(value),
        (error: unknown) => (error instanceof FinanceError ? error.code : String(error)),
      );
      if (name === "getCategoryHistory" || name === "getTagSummary") {
        expect(result, name).toBe("not-found");
        continue;
      }
      for (const id of ids) expect(result.includes(id), `${name} shows ${id}`).toBe(false);
    }

    // And its figures are its own: its dashboard's expenses are its own month rows.
    const { rows } = await sql<{ total: number }>`
      select coalesce(sum(m.amount - m.refunded), 0)::int as total
      from finance.expense_months m join finance.expenses e on e.id = m.expense_id
      where m.house_id = ${otherHouse.houseId} and m.month = ${`${T}-01`}
        and e.deleted_at is null and m.deleted_at is null`.execute(fixtures.db);
    const theirs = await as(otherHouse.user, (tx) => finance.getDashboard(tx, T));
    expect(theirs.summary.expenses - theirs.summary.expected - theirs.summary.estimated).toBe(
      rows[0]!.total,
    );
  });
});
