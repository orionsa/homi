import { randomUUID } from "node:crypto";

import { sql } from "kysely";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { withUserTransaction } from "@/lib/db/transaction";
import { addMonths, monthOf, todayIn } from "@/lib/months";
import {
  addRefund,
  confirmBillPeriod,
  createBill,
  createCategory,
  createExpense,
  createShoppingExpenses,
  createStore,
  deleteCategory,
  deleteExpense,
  deleteRefund,
  setBudget,
  updateExpense,
} from "@/modules/finance";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 009, T008: budget alerts at 80% and 100% after every money change
// (User Story 2; research R2, R3). Each test uses its own category, so
// what one test spends and claims never reaches another.

const fixtures = new Fixtures();
type MoneyMember = TestMember & { categories: Record<string, string> };
let anna: MoneyMember;
let ben: TestMember;

const ZONE = "Asia/Jerusalem";
const today = todayIn(ZONE);
const month = monthOf(today);
const lastMonth = addMonths(month, -1);

const as = <T>(member: TestMember, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(member.user, step, fixtures.db);

/**
 * A category of the house's own, with a name only this test uses, in the
 * first free colour (decision #91: a colour each, 24 at most). The test's
 * categories are deleted after it, so the next test has colours free.
 */
const made: string[] = [];
async function category(): Promise<{ id: string; name: string }> {
  const name = `Cat ${randomUUID().slice(0, 8)}`;
  const { rows } = await sql<{ free: number }>`
    select min(n)::int as free from generate_series(1, 24) as n
    where not exists (
      select 1 from finance.categories c
      where c.house_id = ${anna.houseId} and c.deleted_at is null and c.color = n
    )`.execute(fixtures.db);
  const color = rows[0]!.free;
  const id = await as(anna, (tx) => createCategory(tx, { name, emoji: "🐶", color }));
  made.push(id);
  return { id, name };
}

/** A budget in agorot from this month on. */
const budget = (categoryId: string, agorot: number) =>
  as(anna, (tx) => setBudget(tx, { categoryId, amount: agorot }));

/** An expense in agorot, today unless a date is given. */
const spend = (categoryId: string, agorot: number, paidOn = today, member: TestMember = anna) =>
  as(member, (tx) => createExpense(tx, { amount: agorot, categoryId, paidOn }));

type Alert = {
  member_id: string;
  actor_member_id: string | null;
  params: Record<string, unknown>;
  link: string;
  deliver_after: Date | null;
};

/** The budget alerts about a category, per adult, oldest first. */
async function alertsAbout(name: string): Promise<Alert[]> {
  const { rows } = await sql<Alert>`
    select member_id, actor_member_id, params, link, deliver_after
    from notifications.queue
    where type = 'budget_alert' and params -> 'category' ->> 'name' = ${name}
    order by created_at, id`.execute(fixtures.db);
  return rows;
}

/** The thresholds a category has claimed this month. */
async function claims(categoryId: string): Promise<number[]> {
  const { rows } = await sql<{ threshold: number }>`
    select threshold from finance.budget_alerts_sent
    where category_id = ${categoryId} order by threshold`.execute(fixtures.db);
  return rows.map((row) => row.threshold);
}

/** The thresholds of the alerts Anna got, in order (every adult gets the same ones). */
const thresholds = (alerts: Alert[]) =>
  alerts
    .filter((alert) => alert.member_id === anna.memberId)
    .map((alert) => alert.params.threshold);

beforeAll(async () => {
  requireSupabaseApi();
  anna = await fixtures.moneyHouse("Budget alerts house");
  ben = await fixtures.memberWithLogin(anna.houseId, "adult", "Budget alerts Ben");
});

afterEach(async () => {
  vi.unstubAllEnvs();
  for (const id of made.splice(0)) {
    await sql`update finance.categories set deleted_at = now() where id = ${id}`.execute(
      fixtures.db,
    );
  }
});

afterAll(() => fixtures.cleanUp());

describe("crossing a threshold (research R3)", () => {
  it("009 AC-2.1 reaching 80% alerts every adult with the category, percent and budget", async () => {
    const pets = await category();
    await budget(pets.id, 10000);
    await spend(pets.id, 7900);
    expect(await alertsAbout(pets.name)).toEqual([]);

    await spend(pets.id, 200);
    const alerts = await alertsAbout(pets.name);
    expect(alerts.map((alert) => alert.member_id).sort()).toEqual(
      [anna.memberId, ben.memberId].sort(),
    );
    for (const alert of alerts) {
      expect(alert.params).toEqual({
        threshold: 80,
        category: { name: pets.name },
        percent: 81,
        spent: 8100,
        budget: 10000,
      });
      // The dashboard on this month (research R4).
      expect(alert.link).toBe(`/money?month=${month}`);
    }
    expect(await claims(pets.id)).toEqual([80]);
  });

  it("009 AC-2.2 reaching 100% alerts over budget with the spending and the budget", async () => {
    const pets = await category();
    await budget(pets.id, 10000);
    await spend(pets.id, 8100);
    await spend(pets.id, 3000);
    const alerts = await alertsAbout(pets.name);
    expect(thresholds(alerts)).toEqual([80, 100]);
    expect(alerts.at(-1)!.params).toEqual({
      threshold: 100,
      category: { name: pets.name },
      percent: 111,
      spent: 11100,
      budget: 10000,
    });
    // More spending that month sends nothing new.
    await spend(pets.id, 500);
    expect(await alertsAbout(pets.name)).toHaveLength(4);
  });

  it("009 AC-2.3 a jump past both thresholds sends only the 100% alert and 80% never follows", async () => {
    const toys = await category();
    await budget(toys.id, 5000);
    await spend(toys.id, 6000);
    expect(thresholds(await alertsAbout(toys.name))).toEqual([100]);
    expect(await claims(toys.id)).toEqual([80, 100]);

    // Back under 100% but over 80%, then up again: still nothing.
    const [expense] = (
      await sql<{ id: string }>`
        select id from finance.expenses where category_id = ${toys.id}`.execute(fixtures.db)
    ).rows;
    await as(anna, (tx) => updateExpense(tx, expense!.id, { amount: 4500 }));
    await as(anna, (tx) => updateExpense(tx, expense!.id, { amount: 6000 }));
    expect(thresholds(await alertsAbout(toys.name))).toEqual([100]);
  });

  it("009 AC-2.4 dropping under a threshold and crossing it again sends nothing new that month", async () => {
    const pets = await category();
    await budget(pets.id, 10000);
    const expense = await spend(pets.id, 8500);
    expect(thresholds(await alertsAbout(pets.name))).toEqual([80]);

    const refund = await as(anna, (tx) => addRefund(tx, expense, { amount: 4000 }));
    await spend(pets.id, 1000);
    // Deleting the refund raises spending past 80% again.
    await as(anna, (tx) => deleteRefund(tx, refund));
    expect(thresholds(await alertsAbout(pets.name))).toEqual([80]);
    expect(await claims(pets.id)).toEqual([80]);
  });

  it("009 AC-2.5 the adult who caused it gets it too", async () => {
    const pets = await category();
    await budget(pets.id, 10000);
    await spend(pets.id, 9000, today, ben);
    const alerts = await alertsAbout(pets.name);
    expect(alerts.map((alert) => alert.member_id)).toContain(ben.memberId);
    expect(alerts.every((alert) => alert.actor_member_id === null)).toBe(true);
    // Not only in the list: it may come to Ben's devices at once.
    expect(alerts.find((alert) => alert.member_id === ben.memberId)!.deliver_after).not.toBeNull();
  });

  it("009 AC-2.6 expected and estimated amounts don't count toward alerts", async () => {
    const bills = await category();
    await budget(bills.id, 10000);
    // A fixed bill and a variable one due today, not paid: expected and
    // estimated in this month's totals, but not real spending.
    for (const isFixed of [true, false]) {
      await as(anna, (tx) =>
        createBill(tx, {
          name: `Bill ${randomUUID().slice(0, 6)}`,
          amount: 9000,
          categoryId: bills.id,
          frequency: "monthly",
          firstDueOn: today,
          isFixed,
        }),
      );
    }
    await spend(bills.id, 7000);
    expect(await alertsAbout(bills.name)).toEqual([]);
    expect(await claims(bills.id)).toEqual([]);
  });

  it("009 AC-2.7 a change in a past month alerts nothing", async () => {
    const pets = await category();
    await budget(pets.id, 10000);
    await spend(pets.id, 50000, `${lastMonth}-15`);
    expect(await alertsAbout(pets.name)).toEqual([]);
    expect(await claims(pets.id)).toEqual([]);
  });

  it("009 AC-2.8 a budget set below this month's spending alerts at once, unless already sent", async () => {
    const pets = await category();
    await spend(pets.id, 9000);
    await budget(pets.id, 10000);
    expect(thresholds(await alertsAbout(pets.name))).toEqual([80]);

    // Lowered below what's spent: the 100% alert, once.
    await budget(pets.id, 8000);
    expect(thresholds(await alertsAbout(pets.name))).toEqual([80, 100]);
    await budget(pets.id, 7000);
    expect(thresholds(await alertsAbout(pets.name))).toEqual([80, 100]);
  });
});

describe("every kind of change, and when nothing may be recorded", () => {
  it("two changes saved at the same moment send one alert", async () => {
    const pets = await category();
    await budget(pets.id, 10000);
    await spend(pets.id, 7900);
    // Each alone crosses 80%: only one of them claims it.
    await Promise.all([spend(pets.id, 200), spend(pets.id, 200, today, ben)]);
    expect(thresholds(await alertsAbout(pets.name))).toEqual([80]);
    expect(await alertsAbout(pets.name)).toHaveLength(2);
    expect(await claims(pets.id)).toEqual([80]);
  });

  it("a change that fails sends and records nothing (FR-015)", async () => {
    const pets = await category();
    await budget(pets.id, 10000);
    await expect(
      as(anna, async (tx) => {
        await createExpense(tx, { amount: 9000, categoryId: pets.id, paidOn: today });
        throw new Error("the save failed");
      }),
    ).rejects.toThrow("the save failed");
    expect(await alertsAbout(pets.name)).toEqual([]);
    expect(await claims(pets.id)).toEqual([]);
  });

  it("009 AC-8.5 with dashboard or notifications off in production, nothing is recorded", async () => {
    const { rows } = await sql<{ feature: string; enabled: boolean }>`
      select feature, enabled_in_production as enabled from platform.release_switches
      where feature in ('dashboard', 'notifications') order by feature`.execute(fixtures.db);
    expect(rows).toEqual([
      { feature: "dashboard", enabled: false },
      { feature: "notifications", enabled: false },
    ]);
    const pets = await category();
    await budget(pets.id, 10000);
    vi.stubEnv("HOMI_ENV", "production");
    await spend(pets.id, 9000);
    expect(await alertsAbout(pets.name)).toEqual([]);
    expect(await claims(pets.id)).toEqual([]);

    // Locally and on previews both are on: the next change alerts.
    vi.stubEnv("HOMI_ENV", "test");
    await spend(pets.id, 100);
    expect(thresholds(await alertsAbout(pets.name))).toEqual([80]);
  });

  it("009 AC-8.5 in production with only one of the two switches on, nothing is recorded either", async () => {
    const setSwitch = (feature: string, on: boolean) =>
      sql`update platform.release_switches set enabled_in_production = ${on}
          where feature = ${feature}`.execute(fixtures.db);
    vi.stubEnv("HOMI_ENV", "production");
    try {
      for (const [on, off] of [
        ["dashboard", "notifications"],
        ["notifications", "dashboard"],
      ] as const) {
        await setSwitch(on, true);
        await setSwitch(off, false);
        const pets = await category();
        await budget(pets.id, 10000);
        await spend(pets.id, 9000);
        expect(await alertsAbout(pets.name), `${on} on, ${off} off`).toEqual([]);
        expect(await claims(pets.id), `${on} on, ${off} off`).toEqual([]);
      }
      // Both on: it alerts in production too.
      await setSwitch("dashboard", true);
      await setSwitch("notifications", true);
      const pets = await category();
      await budget(pets.id, 10000);
      await spend(pets.id, 9000);
      expect(await claims(pets.id)).toEqual([80]);
    } finally {
      await setSwitch("dashboard", false);
      await setSwitch("notifications", false);
    }
  });

  it("two small changes saved at the same moment, each under 80% alone, still alert once", async () => {
    const pets = await category();
    await budget(pets.id, 10000);
    await spend(pets.id, 7900);
    // ₪79.50 each alone; ₪80.00 together.
    await Promise.all([spend(pets.id, 50), spend(pets.id, 50, today, ben)]);
    expect(thresholds(await alertsAbout(pets.name))).toEqual([80]);
    expect(await claims(pets.id)).toEqual([80]);
  });

  it("a deleted refund, a confirmed bill, a shopping trip and a moved category each alert", async () => {
    // A deleted refund: the expense counts in full again.
    const refunded = await category();
    const expense = await spend(refunded.id, 9000);
    const refund = await as(anna, (tx) => addRefund(tx, expense, { amount: 5000 }));
    await budget(refunded.id, 10000);
    expect(await alertsAbout(refunded.name)).toEqual([]);
    await as(anna, (tx) => deleteRefund(tx, refund));
    expect(thresholds(await alertsAbout(refunded.name))).toEqual([80]);

    // A confirmed bill: real spending now.
    const bills = await category();
    await budget(bills.id, 10000);
    const billId = await as(anna, (tx) =>
      createBill(tx, {
        name: `Bill ${randomUUID().slice(0, 6)}`,
        amount: 9500,
        categoryId: bills.id,
        frequency: "monthly",
        firstDueOn: today,
        isFixed: true,
      }),
    );
    expect(await alertsAbout(bills.name)).toEqual([]);
    await as(anna, (tx) => confirmBillPeriod(tx, billId, month));
    expect(thresholds(await alertsAbout(bills.name))).toEqual([80]);

    // A shopping trip.
    const groceries = await category();
    await budget(groceries.id, 10000);
    const store = await as(anna, (tx) => createStore(tx, `Store ${randomUUID().slice(0, 6)}`));
    await as(anna, (tx) =>
      createShoppingExpenses(tx, {
        tripId: randomUUID(),
        mustAmount: 6000,
        notMustAmount: 5000,
        categoryId: groceries.id,
        storeId: store,
        paidBy: anna.memberId,
        paidOn: today,
      }),
    );
    expect(thresholds(await alertsAbout(groceries.name))).toEqual([100]);

    // A category deleted with its expenses moved to one with a budget.
    const target = await category();
    const leaving = await category();
    await budget(target.id, 10000);
    await spend(leaving.id, 8000);
    expect(await alertsAbout(target.name)).toEqual([]);
    await as(anna, (tx) => deleteCategory(tx, leaving.id, target.id));
    expect(thresholds(await alertsAbout(target.name))).toEqual([80]);
  });

  it("an expense moved to another category alerts the new one, and a deleted one alerts nothing", async () => {
    const from = await category();
    const to = await category();
    await budget(to.id, 10000);
    const expense = await spend(from.id, 9000);
    await as(anna, (tx) => updateExpense(tx, expense, { categoryId: to.id }));
    expect(thresholds(await alertsAbout(to.name))).toEqual([80]);

    const other = await category();
    await budget(other.id, 10000);
    const small = await spend(other.id, 1000);
    await as(anna, (tx) => deleteExpense(tx, small));
    expect(await alertsAbout(other.name)).toEqual([]);
  });

  it("a default category is named by its key", async () => {
    const food = anna.categories.food_out!;
    await budget(food, 10000);
    await spend(food, 8000);
    const { rows } = await sql<{ params: Record<string, unknown> }>`
      select params from notifications.queue
      where type = 'budget_alert' and member_id = ${anna.memberId}
        and params -> 'category' ->> 'key' = 'food_out'`.execute(fixtures.db);
    expect(rows.map((row) => row.params.category)).toEqual([{ key: "food_out" }]);
  });
});
