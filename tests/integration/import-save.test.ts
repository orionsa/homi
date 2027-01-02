import { randomUUID } from "node:crypto";

import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withUserTransaction, type Transaction } from "@/lib/db/transaction";
import { addMonths, lastDayOf, monthOf, todayIn, type Month } from "@/lib/months";
import * as finance from "@/modules/finance";
import { FinanceError, type ImportInput } from "@/modules/finance";

import en from "../../messages/en.json";
import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 015, T006 (AC-1.9, AC-1.11, AC-2.3, AC-2.5, AC-4.3, AC-7.2; SC-002;
// research R6): an import is saved whole or not at all, once.

const fixtures = new Fixtures();
type MoneyHouse = TestMember & { categories: Record<string, string> };
let house: MoneyHouse;
let partner: TestMember;

const NOW = monthOf(todayIn("Asia/Jerusalem"));
const LAST = addMonths(NOW, -1);

beforeAll(async () => {
  requireSupabaseApi();
  house = await fixtures.moneyHouse("Import house");
  partner = await fixtures.memberWithLogin(house.houseId, "adult", "Import partner");
});
afterAll(() => fixtures.cleanUp());

const as = <R>(person: TestMember, step: (tx: Transaction) => Promise<R>) =>
  withUserTransaction(person.user, step, fixtures.db);
const save = (input: ImportInput, by: TestMember = house) =>
  as(by, (tx) => finance.importMoney(tx, input));

type Expense = ImportInput["expenses"][number];
const expense = (change: Partial<Expense> = {}): Expense => ({
  amount: 12_345,
  day: 14,
  category: { id: house.categories.supermarket! },
  isMust: true,
  description: "Made up",
  ...change,
});
const importOf = (change: Partial<ImportInput> = {}): ImportInput => ({
  id: randomUUID(),
  spreadsheet: { fileId: "made-up-spreadsheet-id-0001", name: "Made-up expenses" },
  month: LAST,
  payerId: house.memberId,
  newCategories: [],
  expenses: [expense()],
  incomes: [],
  layouts: [],
  matches: [],
  ...change,
});

/** What an import left in the house's money, straight from the tables. */
async function savedBy(importId: string) {
  const { rows } = await sql<{
    amount: number;
    paid_on: string;
    paid_by: string;
    category_id: string;
    is_must: boolean;
    description: string | null;
    month: string;
    counted: number;
  }>`
    select e.amount::int, e.paid_on::text, e.paid_by, e.category_id, e.is_must, e.description,
           m.month::text, m.amount::int as counted
    from finance.expenses e join finance.expense_months m on m.expense_id = e.id
    where e.source = 'import' and e.source_id = ${importId}
    order by e.amount, e.paid_on`.execute(fixtures.db);
  return rows;
}

/** How many of everything the house has, to prove that nothing was saved. */
async function counts(houseId = house.houseId) {
  const { rows } = await sql<Record<string, number>>`
    select (select count(*)::int from finance.imports where house_id = ${houseId}) as imports,
           (select count(*)::int from finance.expenses where house_id = ${houseId}) as expenses,
           (select count(*)::int from finance.expense_months where house_id = ${houseId}) as months,
           (select count(*)::int from finance.income_entries where house_id = ${houseId}) as incomes,
           (select count(*)::int from finance.categories where house_id = ${houseId}) as categories,
           (select count(*)::int from finance.import_layouts where house_id = ${houseId}) as layouts,
           (select count(*)::int from finance.import_matches where house_id = ${houseId}) as matches
  `.execute(fixtures.db);
  return rows[0]!;
}

async function refusedWithNothingSaved(input: ImportInput, refusal: FinanceError | null) {
  const before = await counts();
  const sent = expect(save(input)).rejects;
  await (refusal ? sent.toEqual(refusal) : sent.toThrow());
  expect(await counts()).toEqual(before);
}

describe("saving an import", () => {
  it("015 AC-1.9 every row is saved with its exact amount, day, category and description, or none is", async () => {
    const input = importOf({
      expenses: [
        expense({ amount: 1, day: 1, description: null as never }),
        expense({
          amount: 31_050,
          day: 28,
          category: { id: house.categories.car! },
          isMust: false,
        }),
      ].map((each) => ({ ...each, description: each.description ?? "" })),
    });
    expect(await save(input)).toEqual({ expenses: 2, incomes: 0 });
    const common = { paid_by: house.memberId, month: `${LAST}-01` };
    expect(await savedBy(input.id)).toEqual([
      {
        ...common,
        amount: 1,
        counted: 1,
        paid_on: `${LAST}-01`,
        category_id: house.categories.supermarket,
        is_must: true,
        description: null,
      },
      {
        ...common,
        amount: 31_050,
        counted: 31_050,
        paid_on: `${LAST}-28`,
        category_id: house.categories.car,
        is_must: false,
        description: "Made up",
      },
    ]);

    // A fault in the last group takes the groups before it back too.
    const many = Array.from({ length: 600 }, (_, index) => expense({ amount: index + 1 }));
    const broken = [...many, expense({ category: { ref: "nobody made this one" } })];
    await refusedWithNothingSaved(importOf({ expenses: broken }), new FinanceError("invalid"));
  });

  it("015 AC-1.10 an imported expense is changed, tagged, refunded and deleted like any other", async () => {
    const input = importOf();
    await save(input);
    const { id } = await fixtures.db
      .selectFrom("finance.expenses")
      .select("id")
      .where("source_id", "=", input.id)
      .executeTakeFirstOrThrow();
    await as(partner, async (tx) => {
      await finance.updateExpense(tx, id, { amount: 2_000, description: "Changed" });
      await finance.setExpenseTags(tx, id, [
        await finance.createTag(tx, `Imported ${id.slice(0, 8)}`),
      ]);
      await finance.addRefund(tx, id, { amount: 500 });
    });
    const detail = await as(house, (tx) => finance.getExpense(tx, id));
    expect(detail).toMatchObject({ amount: 2_000, description: "Changed" });
    expect([detail.tags.length, detail.refunds.length]).toEqual([1, 1]);
    await as(house, (tx) => finance.deleteExpense(tx, id));
    await expect(as(house, (tx) => finance.getExpense(tx, id))).rejects.toThrow();
  });

  it("015 AC-1.11 all its expenses have the chosen payer", async () => {
    const input = importOf({
      payerId: partner.memberId,
      expenses: [expense(), expense({ day: 2 }), expense({ day: 3 })],
    });
    await save(input);
    const payers = (await savedBy(input.id)).map((row) => row.paid_by);
    expect(payers).toEqual([partner.memberId, partner.memberId, partner.memberId]);

    const kid = await fixtures.kidIn(house.houseId, "Import kid");
    const removed = await fixtures.removedMemberWithLogin(house.houseId, "Left the house");
    const stranger = await fixtures.houseWithMember("Another house");
    for (const payerId of [kid, removed.memberId, stranger.memberId]) {
      await refusedWithNothingSaved(importOf({ payerId }), new FinanceError("invalid-member"));
      const incomes = [{ amount: 100, memberId: payerId, description: "" }];
      await refusedWithNothingSaved(importOf({ incomes }), new FinanceError("invalid-member"));
    }
  });

  it("015 AC-4.3 a ticked line is a one-off income on the first", async () => {
    const input = importOf({
      expenses: [],
      incomes: [
        { amount: 900_000, memberId: partner.memberId, description: "Salary" },
        { amount: 100, memberId: null, description: "Interest" },
      ],
    });
    expect(await save(input)).toEqual({ expenses: 0, incomes: 2 });
    const { rows } = await sql`
      select amount::int, member_id, description, source, month::text, received_on::text, income_id
      from finance.income_entries where import_id = ${input.id} order by amount desc`.execute(
      fixtures.db,
    );
    const common = { source: "one_off", month: `${LAST}-01`, received_on: `${LAST}-01` };
    expect(rows).toEqual([
      {
        ...common,
        amount: 900_000,
        member_id: partner.memberId,
        description: "Salary",
        income_id: null,
      },
      { ...common, amount: 100, member_id: null, description: "Interest", income_id: null },
    ]);
  });

  it("015 AC-7.2 only the money, the import and the answers are kept", async () => {
    const before = await counts();
    const input = importOf({
      newCategories: [{ ref: "n1", name: "Pets" }],
      expenses: [expense({ category: { ref: "n1" } })],
      layouts: [{ titles: "date|what|sum", kind: "expenses", columns: { date: 0, amount: 2 } }],
      matches: [
        { kind: "category", oldName: "  The DOG ", to: { ref: "n1" } },
        { kind: "category", oldName: "", to: "skip" },
        { kind: "must", oldName: "Luxury", isMust: false },
        { kind: "income", oldName: "Salary", to: { memberId: partner.memberId } },
        { kind: "income", oldName: "Balance", to: "skip" },
      ],
    });
    await save(input);
    expect(await counts()).toEqual({
      imports: before.imports! + 1,
      expenses: before.expenses! + 1,
      months: before.months! + 1,
      incomes: before.incomes,
      categories: before.categories! + 1,
      layouts: before.layouts! + 1,
      matches: before.matches! + 5,
    });
    const { rows } = await sql`
      select google_file_id, spreadsheet_name, month::text, expense_count, income_count, created_by
      from finance.imports where id = ${input.id}`.execute(fixtures.db);
    expect(rows).toEqual([
      {
        google_file_id: input.spreadsheet.fileId,
        spreadsheet_name: "Made-up expenses",
        month: `${LAST}-01`,
        expense_count: 1,
        income_count: 0,
        created_by: house.memberId,
      },
    ]);

    // The same answers again, one of them changed: the latest wins.
    await save({
      ...input,
      id: randomUUID(),
      newCategories: [],
      expenses: [expense()],
      layouts: [{ titles: "date|what|sum", kind: "skip", columns: {} }],
      matches: [{ kind: "category", oldName: "the dog", to: { id: house.categories.other! } }],
    });
    const answers = await sql`
      select m.old_name, m.category_id, l.kind, l.columns
      from finance.import_matches m, finance.import_layouts l
      where m.house_id = ${house.houseId} and l.house_id = m.house_id
        and m.old_name = 'the dog'`.execute(fixtures.db);
    expect(answers.rows).toEqual([
      { old_name: "the dog", category_id: house.categories.other, kind: "skip", columns: {} },
    ]);
  });
});

describe("its new categories", () => {
  it("015 AC-2.3 the 24-category limit holds", async () => {
    const full = await fixtures.moneyHouse("Nearly full house");
    // 14 default ones, so 10 more fit.
    const asked = (count: number) => {
      const refs = Array.from({ length: count }, (_, index) => `n${index}`);
      return importOf({
        payerId: full.memberId,
        newCategories: refs.map((ref) => ({ ref, name: `New ${ref}` })),
        expenses: refs.map((ref) => expense({ category: { ref } })),
      });
    };
    await expect(save(asked(11), full)).rejects.toEqual(new FinanceError("too-many-categories"));
    expect((await counts(full.houseId)).categories).toBe(14);
    await save(asked(10), full);
    const categories = await as(full, (tx) => finance.listCategories(tx));
    expect(new Set(categories.map(({ color }) => color)).size).toBe(24);
    expect(categories.slice(14).map(({ name }) => name)).toEqual(
      Array.from({ length: 10 }, (_, index) => `New n${index}`),
    );
  });

  it("015 AC-2.5 a failed import creates no category", async () => {
    const newCategories = [{ ref: "n1", name: "Never made" }];
    const expenses = [expense({ category: { ref: "n1" } })];
    await refusedWithNothingSaved(
      importOf({ newCategories, expenses, payerId: randomUUID() }),
      new FinanceError("invalid-member"),
    );
    const defaultName = en.financeCategories.car;
    // A name the house already has, and a default category's.
    for (const name of ["pets", defaultName]) {
      await refusedWithNothingSaved(
        importOf({ newCategories: [{ ref: "n1", name }], expenses }),
        new FinanceError("name-taken"),
      );
    }
    // One that no expense needs.
    await refusedWithNothingSaved(importOf({ newCategories }), null);
  });

  it("015 AC-1.9 a category deleted meanwhile is named", async () => {
    const gone = await as(house, async (tx) => {
      const id = await finance.createCategory(tx, { name: "Short-lived", emoji: "📦", color: 24 });
      await finance.deleteCategory(tx, id);
      return id;
    });
    await refusedWithNothingSaved(
      importOf({ expenses: [expense(), expense({ category: { id: gone } })] }),
      new FinanceError("category-gone", undefined, [gone]),
    );
    const other = await fixtures.moneyHouse("Somebody else's categories");
    const theirs = other.categories.car!;
    await refusedWithNothingSaved(
      importOf({ expenses: [expense({ category: { id: theirs } })] }),
      new FinanceError("category-gone", undefined, [theirs]),
    );
  });
});

describe("only what's allowed", () => {
  const thirtyDays = (): Month => {
    let month = LAST;
    while (!lastDayOf(month).endsWith("30")) month = addMonths(month, -1);
    return month;
  };

  it("015 AC-1.5 only a month that's over, and days it has", async () => {
    await refusedWithNothingSaved(importOf({ month: NOW }), new FinanceError("month-not-over"));
    await refusedWithNothingSaved(
      importOf({ month: addMonths(NOW, 1) }),
      new FinanceError("month-not-over"),
    );
    await refusedWithNothingSaved(
      importOf({ month: addMonths(NOW, -120) }),
      new FinanceError("too-old"),
    );
    await refusedWithNothingSaved(
      importOf({ month: thirtyDays(), expenses: [expense({ day: 31 })] }),
      new FinanceError("invalid"),
    );
    const oldest = importOf({ month: addMonths(NOW, -119) });
    expect(await save(oldest)).toEqual({ expenses: 1, incomes: 0 });
  });

  it("refuses 1,001 rows, no rows, and amounts that aren't whole agorot", async () => {
    await refusedWithNothingSaved(
      importOf({ expenses: Array.from({ length: 1001 }, () => expense()) }),
      new FinanceError("too-many-rows"),
    );
    for (const expenses of [[], [expense({ amount: 0 })], [expense({ amount: 1.5 })]]) {
      await refusedWithNothingSaved(importOf({ expenses }), null);
    }
  });

  it("015 AC-7.1 another house's import id shows nothing of it", async () => {
    const input = importOf();
    await save(input);
    const stranger = await fixtures.moneyHouse("Curious house");
    await expect(
      save(
        {
          ...input,
          payerId: stranger.memberId,
          expenses: [expense({ category: { id: stranger.categories.car! } })],
        },
        stranger,
      ),
    ).rejects.toEqual(new FinanceError("invalid"));
    expect((await counts(stranger.houseId)).expenses).toBe(0);
  });
});

describe("sent more than once", () => {
  it("015 AC-1.9 the same import sent twice, also at the same moment, is saved once", async () => {
    const input = importOf({
      newCategories: [{ ref: "n1", name: "Only once" }],
      expenses: [expense({ category: { ref: "n1" } }), expense()],
    });
    const before = await counts();
    const result = { expenses: 2, incomes: 0 };
    expect(await Promise.all([save(input), save(input), save(input, partner)])).toEqual([
      result,
      result,
      result,
    ]);
    expect(await save(input)).toEqual(result);
    expect(await counts()).toEqual({
      ...before,
      imports: before.imports! + 1,
      expenses: before.expenses! + 2,
      months: before.months! + 2,
      categories: before.categories! + 1,
    });
  });

  it("two adults importing at once both succeed, or are told why", async () => {
    const mine = importOf({
      newCategories: [{ ref: "n1", name: "Garden" }],
      expenses: [expense({ category: { ref: "n1" } }), expense()],
      matches: ["a", "b", "c"].map((oldName) => ({ kind: "must", oldName, isMust: true }) as const),
    });
    const theirs = {
      ...mine,
      id: randomUUID(),
      newCategories: [{ ref: "n1", name: "Hobbies" }],
      matches: [...mine.matches].reverse(),
    };
    await Promise.all([save(mine), save(theirs, partner)]);
    // The same new name from both: the second is refused whole.
    const same = [importOf(), importOf()].map((each) => ({
      ...each,
      newCategories: [{ ref: "n1", name: "Same name" }],
      expenses: [expense({ category: { ref: "n1" } })],
    }));
    const results = await Promise.allSettled([save(same[0]!), save(same[1]!, partner)]);
    expect(results.map(({ status }) => status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(results.find((each) => each.status === "rejected")).toMatchObject({
      reason: new FinanceError("name-taken"),
    });
  });
});

describe("a whole month (SC-002)", () => {
  it(
    "1,000 rows are saved within 20 seconds, and the month adds up",
    { timeout: 60_000 },
    async () => {
      const big = await fixtures.moneyHouse("Big import house");
      const ids = Object.values(big.categories);
      const expenses = Array.from({ length: 998 }, (_, index) =>
        expense({
          amount: index * 37 + 1,
          day: (index % 28) + 1,
          category: { id: ids[index % ids.length]! },
        }),
      );
      const incomes = [900_000, 800_000].map((amount) => ({
        amount,
        memberId: null,
        description: "",
      }));
      const month = addMonths(NOW, -3);
      const start = performance.now();
      await save(importOf({ payerId: big.memberId, month, expenses, incomes }), big);
      expect(performance.now() - start).toBeLessThan(20_000);

      const summary = await as(big, (tx) => finance.getMonthSummary(tx, month));
      const sum = (rows: { amount: number }[]) => rows.reduce((so, { amount }) => so + amount, 0);
      expect(summary).toMatchObject({ expenses: sum(expenses), income: 1_700_000 });
      for (const id of ids) {
        expect(summary.categories.find((each) => each.categoryId === id)?.total).toBe(
          sum(expenses.filter(({ category }) => "id" in category && category.id === id)),
        );
      }
      const { rows } = await sql`
      select 1 from notifications.queue where house_id = ${big.houseId}`.execute(fixtures.db);
      expect(rows).toEqual([]);
    },
  );
});
