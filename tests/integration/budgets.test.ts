import { randomUUID } from "node:crypto";

import { sql } from "kysely";
import { ZodError } from "zod";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withUserTransaction, type SignedInUser } from "@/lib/db/transaction";
import { addMonths, monthOf, todayIn } from "@/lib/months";
import {
  FinanceError,
  getBudgetProgress,
  listBudgets,
  removeBudget,
  setBudget,
} from "@/modules/finance";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 009, T005: setting, changing and removing a category's budget
// (User Story 1; research R1), and the Budgets screen's list.

const fixtures = new Fixtures();
type MoneyMember = TestMember & { categories: Record<string, string> };
let house: MoneyMember;
let adult: TestMember;
let other: MoneyMember;

const T = monthOf(todayIn("Asia/Jerusalem"));
const L = addMonths(T, -1);

const as = <R>(user: SignedInUser, step: Parameters<typeof withUserTransaction<R>>[1]) =>
  withUserTransaction(user, step, fixtures.db);

/** The category's budget rows, oldest first, as stored. */
async function rows(categoryId: string) {
  const { rows } = await sql<{ starts_on: string; amount: string | null; deleted: boolean }>`
    select to_char(starts_on, 'YYYY-MM') as starts_on, amount::text, deleted_at is not null as deleted
    from finance.budgets where category_id = ${categoryId} order by starts_on, created_at`.execute(
    fixtures.db,
  );
  return rows;
}

/** An earlier month's budget row, written directly (budgets are only ever set for this month). */
async function earlierBudget(categoryId: string, month: string, amount: number | null) {
  await sql`
    insert into finance.budgets (house_id, category_id, starts_on, amount)
    values (${house.houseId}, ${categoryId}, ${`${month}-01`}::date, ${amount})`.execute(
    fixtures.db,
  );
}

beforeAll(async () => {
  requireSupabaseApi();
  house = await fixtures.moneyHouse("Budgets house");
  adult = await fixtures.memberWithLogin(house.houseId, "adult", "Budgets adult");
  other = await fixtures.moneyHouse("Budgets other house");
});

afterAll(() => fixtures.cleanUp());

describe("setting a budget", () => {
  it("009 AC-1.2 a new budget applies from this month and earlier months have none", async () => {
    const gifts = house.categories.gifts_events!;
    await as(adult.user, (tx) => setBudget(tx, { categoryId: gifts, amount: "500.50" }));
    expect(await rows(gifts)).toEqual([{ starts_on: T, amount: "50050", deleted: false }]);
    const now = await as(adult.user, (tx) => getBudgetProgress(tx, T));
    expect(now.rows.find((row) => row.categoryId === gifts)?.budget).toBe(50050);
    const before = await as(adult.user, (tx) => getBudgetProgress(tx, L));
    expect(before.rows.some((row) => row.categoryId === gifts)).toBe(false);
    const listed = await as(adult.user, (tx) => listBudgets(tx));
    expect(listed.find((each) => each.id === gifts)).toMatchObject({
      amount: 50050,
      changedThisMonth: true,
    });
  });

  it("009 AC-1.3 changing a budget leaves earlier months' amounts", async () => {
    const car = house.categories.car!;
    await earlierBudget(car, addMonths(T, -3), 80000);
    await as(adult.user, (tx) => setBudget(tx, { categoryId: car, amount: 100000 }));
    // Changing it again this month updates this month's row, not a new one.
    await as(adult.user, (tx) => setBudget(tx, { categoryId: car, amount: 120000 }));
    expect(await rows(car)).toEqual([
      { starts_on: addMonths(T, -3), amount: "80000", deleted: false },
      { starts_on: T, amount: "120000", deleted: false },
    ]);
    const before = await as(adult.user, (tx) => getBudgetProgress(tx, L));
    expect(before.rows.find((row) => row.categoryId === car)?.budget).toBe(80000);
    const now = await as(adult.user, (tx) => getBudgetProgress(tx, T));
    expect(now.rows.find((row) => row.categoryId === car)?.budget).toBe(120000);
  });

  it("refusals: another house's category or a deleted one is not found, ₪0 is invalid", async () => {
    await expect(
      as(adult.user, (tx) => setBudget(tx, { categoryId: other.categories.car!, amount: 1000 })),
    ).rejects.toEqual(new FinanceError("not-found"));
    const gone = randomUUID();
    await sql`
      insert into finance.categories (id, house_id, name, emoji, color, sort_order, deleted_at)
      values (${gone}, ${house.houseId}, 'Gone', '🗑️', 1, 60, now())`.execute(fixtures.db);
    await expect(
      as(adult.user, (tx) => setBudget(tx, { categoryId: gone, amount: 1000 })),
    ).rejects.toEqual(new FinanceError("not-found"));
    await expect(
      as(adult.user, (tx) => removeBudget(tx, { categoryId: other.categories.car! })),
    ).rejects.toEqual(new FinanceError("not-found"));
    for (const amount of [0, "0", "-5", "abc", 1_000_000_000]) {
      await expect(
        as(adult.user, (tx) => setBudget(tx, { categoryId: house.categories.other!, amount })),
        String(amount),
      ).rejects.toBeInstanceOf(ZodError);
    }
    expect(await rows(house.categories.other!)).toEqual([]);
    expect(await rows(other.categories.car!)).toEqual([]);
  });
});

describe("removing a budget", () => {
  it("009 AC-1.4 removing a budget ends it from this month, and setting the old amount back restores the month", async () => {
    const clothes = house.categories.clothes!;
    await earlierBudget(clothes, addMonths(T, -2), 40000);
    await as(adult.user, (tx) => setBudget(tx, { categoryId: clothes, amount: 60000 }));

    const { previousAmount } = await as(adult.user, (tx) =>
      removeBudget(tx, { categoryId: clothes }),
    );
    expect(previousAmount).toBe(60000);
    // No budget from this month on; earlier months keep theirs.
    expect(
      (await as(adult.user, (tx) => getBudgetProgress(tx, T))).rows.some(
        (row) => row.categoryId === clothes,
      ),
    ).toBe(false);
    expect(
      (await as(adult.user, (tx) => getBudgetProgress(tx, L))).rows.find(
        (row) => row.categoryId === clothes,
      )?.budget,
    ).toBe(40000);
    expect(
      (await as(adult.user, (tx) => listBudgets(tx))).find((each) => each.id === clothes)?.amount,
    ).toBeNull();
    // Removing again: there's nothing to remove.
    await expect(as(adult.user, (tx) => removeBudget(tx, { categoryId: clothes }))).rejects.toEqual(
      new FinanceError("no-budget"),
    );

    // Undo: the toast sets the old amount back.
    await as(adult.user, (tx) => setBudget(tx, { categoryId: clothes, amount: previousAmount }));
    expect(await rows(clothes)).toEqual([
      { starts_on: addMonths(T, -2), amount: "40000", deleted: false },
      { starts_on: T, amount: "60000", deleted: false },
    ]);
  });

  it("removing a budget set in an earlier month writes this month's empty row", async () => {
    const health = house.categories.health!;
    await earlierBudget(health, L, 30000);
    const { previousAmount } = await as(adult.user, (tx) =>
      removeBudget(tx, { categoryId: health }),
    );
    expect(previousAmount).toBe(30000);
    expect(await rows(health)).toEqual([
      { starts_on: L, amount: "30000", deleted: false },
      { starts_on: T, amount: null, deleted: false },
    ]);
  });

  it("a category with no budget can't have it removed", async () => {
    await expect(
      as(adult.user, (tx) => removeBudget(tx, { categoryId: house.categories.loans! })),
    ).rejects.toEqual(new FinanceError("no-budget"));
  });
});

describe("the Budgets list", () => {
  it("009 AC-1.5 a hidden category keeps its budget and is listed apart", async () => {
    const leisure = house.categories.leisure!;
    const kids = house.categories.kids_education!;
    await as(adult.user, (tx) => setBudget(tx, { categoryId: leisure, amount: 90000 }));
    await sql`
      update finance.categories set hidden = true where id = any(${[leisure, kids]}::uuid[])`.execute(
      fixtures.db,
    );
    const listed = await as(adult.user, (tx) => listBudgets(tx));
    // The hidden category with a budget is listed (marked hidden); the hidden one without isn't.
    expect(listed.find((each) => each.id === leisure)).toMatchObject({
      hidden: true,
      amount: 90000,
    });
    expect(listed.some((each) => each.id === kids)).toBe(false);
    // Its budget still counts.
    const progress = await as(adult.user, (tx) => getBudgetProgress(tx, T));
    expect(progress.rows.find((row) => row.categoryId === leisure)).toMatchObject({
      hidden: true,
      budget: 90000,
    });
    // The rest are every category that isn't hidden, in the house's order.
    const { rows: order } = await sql<{ id: string }>`
      select id from finance.categories
      where house_id = ${house.houseId} and deleted_at is null and not hidden
      order by sort_order, id`.execute(fixtures.db);
    expect(listed.filter((each) => !each.hidden).map((each) => each.id)).toEqual(
      order.map((row) => row.id),
    );
  });
});

describe("history", () => {
  it("009 AC-8.3 every budget change is in the audit log, and removing deletes no row", async () => {
    const maintenance = house.categories.home_maintenance!;
    await as(adult.user, (tx) => setBudget(tx, { categoryId: maintenance, amount: 10000 }));
    await as(adult.user, (tx) => setBudget(tx, { categoryId: maintenance, amount: 15000 }));
    await as(adult.user, (tx) => removeBudget(tx, { categoryId: maintenance }));
    const { rows: log } = await sql<{
      action: string;
      actor: string | null;
      before: string | null;
      after: string | null;
    }>`
      select a.action, a.actor_member_id as actor, a.before ->> 'amount' as before, a.after ->> 'amount' as after
      from platform.audit_log a join finance.budgets b on b.id = a.row_id
      where a.table_name = 'finance.budgets' and b.category_id = ${maintenance}
      order by a.id`.execute(fixtures.db);
    expect(log).toEqual([
      { action: "insert", actor: adult.memberId, before: null, after: "10000" },
      { action: "update", actor: adult.memberId, before: "10000", after: "15000" },
      { action: "update", actor: adult.memberId, before: "15000", after: null },
    ]);
    expect(await rows(maintenance)).toEqual([{ starts_on: T, amount: null, deleted: false }]);
  });
});
