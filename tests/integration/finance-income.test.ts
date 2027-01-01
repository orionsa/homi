import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  withSystemTransaction,
  withUserTransaction,
  type SignedInUser,
} from "@/lib/db/transaction";
import { financeIncomeJob } from "@/lib/jobs/financeIncome";
import { addMonths, firstDayOf, monthOf, todayIn, type Month } from "@/lib/months";
import {
  addDueIncomeForAllHouses,
  addMissingIncome,
  addOneOffIncome,
  createRecurringIncome,
  deleteIncomeEntry,
  deleteRecurringIncome,
  FinanceError,
  getMonthSummary,
  listDeleted,
  listMonthIncome,
  listRecurringIncome,
  restoreIncomeEntry,
  restoreRecurringIncome,
  updateIncomeEntry,
  updateRecurringIncome,
} from "@/modules/finance";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 003, T015: income and the `finance-income` job (User Story 4;
// research R8), as the app and the job call them.

const fixtures = new Fixtures();
let adult: TestMember & { categories: Record<string, string> };
let admin: TestMember;
let kidId: string;

const today = todayIn("Asia/Jerusalem");
const T = monthOf(today);
/** A moment in the middle of a month, for running the job "later". */
const midMonth = (month: Month) => new Date(`${month}-15T12:00:00Z`);

const as = <R>(user: SignedInUser, step: Parameters<typeof withUserTransaction<R>>[1]) =>
  withUserTransaction(user, step, fixtures.db);
const runJob = (now?: Date) =>
  withSystemTransaction((tx) => addDueIncomeForAllHouses(tx, now), fixtures.db);

/** An income's entries (deleted ones too), month by month, read directly. */
async function entriesOf(incomeId: string) {
  const { rows } = await sql<{ month: string; amount: string; deleted: boolean }>`
    select to_char(month, 'YYYY-MM') as month, amount::text, deleted_at is not null as deleted
    from finance.income_entries where income_id = ${incomeId} order by month`.execute(fixtures.db);
  return rows.map((row) => ({
    month: row.month,
    amount: Number(row.amount),
    deleted: row.deleted,
  }));
}

beforeAll(async () => {
  requireSupabaseApi();
  adult = await fixtures.moneyHouse("Income house");
  admin = await fixtures.memberWithLogin(adult.houseId, "admin", "Income admin");
  kidId = await fixtures.kidIn(adult.houseId, "Income kid");
});

afterAll(() => fixtures.cleanUp());

describe("recurring income", () => {
  it("003 AC-4.1 recurring income is saved and this month's entry appears", async () => {
    const id = await as(adult.user, (tx) =>
      createRecurringIncome(tx, {
        name: " Salary share ",
        amount: "8,000",
        memberId: adult.memberId,
        startsMonth: T,
      }),
    );
    const income = (await as(adult.user, listRecurringIncome)).find((each) => each.id === id);
    expect(income).toMatchObject({
      name: "Salary share",
      amount: 800000,
      memberId: adult.memberId,
      startsMonth: T,
      endsMonth: null,
      ended: false,
    });
    const entries = await as(admin.user, (tx) => listMonthIncome(tx, T));
    expect(entries.find((entry) => entry.incomeId === id)).toMatchObject({
      source: "recurring",
      amount: 800000,
      name: "Salary share",
      month: T,
    });
    // Household income has no member; a kid can't own income.
    const allowance = await as(adult.user, (tx) =>
      createRecurringIncome(tx, {
        name: "Child allowance",
        amount: 17300,
        memberId: null,
        startsMonth: T,
      }),
    );
    expect(
      (await as(adult.user, listRecurringIncome)).find((each) => each.id === allowance)?.owner,
    ).toBeNull();
    await expect(
      as(adult.user, (tx) =>
        createRecurringIncome(tx, { name: "Pocket", amount: 100, memberId: kidId, startsMonth: T }),
      ),
    ).rejects.toEqual(new FinanceError("invalid-member"));
  });

  it("003 AC-4.2 the job adds each month once, also when run twice and after missed days", async () => {
    // Recurring income that started three months ago, whose entries were
    // never added (the job "missed" them).
    const { rows } = await sql<{ id: string }>`
      insert into finance.incomes (house_id, name, member_id, starts_month)
      values (${adult.houseId}, 'Missed', ${admin.memberId}, ${firstDayOf(addMonths(T, -3))})
      returning id`.execute(fixtures.db);
    const id = rows[0]!.id;
    await sql`
      insert into finance.income_versions (house_id, income_id, effective_month, amount)
      values (${adult.houseId}, ${id}, ${firstDayOf(addMonths(T, -3))}, 5000)`.execute(fixtures.db);

    await runJob();
    await runJob();
    const months = [addMonths(T, -3), addMonths(T, -2), addMonths(T, -1), T];
    expect(await entriesOf(id)).toEqual(
      months.map((month) => ({ month, amount: 5000, deleted: false })),
    );
    // Added by the job: no member as author ("Homi" in the audit log).
    const { rows: authors } = await sql<{ created_by: string | null }>`
      select created_by from finance.income_entries where income_id = ${id}`.execute(fixtures.db);
    expect(authors.every((row) => row.created_by === null)).toBe(true);
    const { rows: audit } = await sql<{ n: number }>`
      select count(*)::int as n from platform.audit_log
      where table_name = 'finance.income_entries' and actor_member_id is null
        and row_id in (select id from finance.income_entries where income_id = ${id})`.execute(
      fixtures.db,
    );
    expect(audit[0]?.n).toBe(4);

    // A deleted month is never added again.
    const entry = (await as(adult.user, (tx) => listMonthIncome(tx, T))).find(
      (each) => each.incomeId === id,
    )!;
    await as(adult.user, (tx) => deleteIncomeEntry(tx, entry.id));
    await runJob();
    expect((await entriesOf(id)).filter((each) => each.month === T)).toEqual([
      { month: T, amount: 5000, deleted: true },
    ]);
    // The next month comes when it begins.
    await runJob(midMonth(addMonths(T, 1)));
    expect((await entriesOf(id)).at(-1)).toEqual({
      month: addMonths(T, 1),
      amount: 5000,
      deleted: false,
    });
  });

  it("003 AC-4.2 a screen adds the months the job missed, once, and never a deleted one", async () => {
    // A house of its own, with a salary since last month and no entries: the
    // job didn't run.
    const house = await fixtures.moneyHouse("Missing income house");
    const { rows } = await sql<{ id: string }>`
      insert into finance.incomes (house_id, name, member_id, starts_month)
      values (${house.houseId}, 'Salary', ${house.memberId}, ${firstDayOf(addMonths(T, -1))})
      returning id`.execute(fixtures.db);
    const id = rows[0]!.id;
    await sql`
      insert into finance.income_versions (house_id, income_id, effective_month, amount)
      values (${house.houseId}, ${id}, ${firstDayOf(addMonths(T, -1))}, 5000)`.execute(fixtures.db);

    // Two screens opened at once add each month once between them.
    const added = await Promise.all([
      as(house.user, addMissingIncome),
      as(house.user, addMissingIncome),
    ]);
    expect(added[0] + added[1]).toBe(2);
    expect(await entriesOf(id)).toEqual(
      [addMonths(T, -1), T].map((month) => ({ month, amount: 5000, deleted: false })),
    );
    expect((await as(house.user, (tx) => getMonthSummary(tx, T))).income).toBe(5000);

    // Nothing missing: nothing added, and a deleted month stays deleted.
    const entry = (await as(house.user, (tx) => listMonthIncome(tx, T)))[0]!;
    await as(house.user, (tx) => deleteIncomeEntry(tx, entry.id));
    expect(await as(house.user, addMissingIncome)).toBe(0);
    expect((await entriesOf(id)).at(-1)).toEqual({ month: T, amount: 5000, deleted: true });

    // Only the caller's own house is touched.
    await expect(
      as(adult.user, async (tx) => {
        await addMissingIncome(tx);
        return (await listRecurringIncome(tx)).some((income) => income.id === id);
      }),
    ).resolves.toBe(false);
  });

  it("003 AC-4.4 just this month and from now on", async () => {
    const id = await as(adult.user, (tx) =>
      createRecurringIncome(tx, {
        name: "Contribution",
        amount: 800000,
        memberId: adult.memberId,
        startsMonth: addMonths(T, -1),
      }),
    );
    await as(adult.user, (tx) =>
      updateRecurringIncome(tx, id, { amount: 850000 }, { scope: "this", month: addMonths(T, -1) }),
    );
    expect((await entriesOf(id)).map((each) => each.amount)).toEqual([850000, 800000]);
    await as(adult.user, (tx) =>
      updateRecurringIncome(tx, id, { amount: "9,000" }, { scope: "from-now-on", month: T }),
    );
    expect((await entriesOf(id)).map((each) => each.amount)).toEqual([850000, 900000]);
    await runJob(midMonth(addMonths(T, 1)));
    expect((await entriesOf(id)).map((each) => each.amount)).toEqual([850000, 900000, 900000]);
  });

  it("003 AC-4.6 stopping and deleting income behave like bills", async () => {
    const id = await as(adult.user, (tx) =>
      createRecurringIncome(tx, {
        name: "Stopping",
        amount: 1000,
        memberId: null,
        startsMonth: addMonths(T, -2),
      }),
    );
    // Stopped at last month: this month's entry was already added and stays,
    // and nothing comes later.
    await as(adult.user, (tx) => updateRecurringIncome(tx, id, { endsMonth: addMonths(T, -1) }));
    await runJob(midMonth(addMonths(T, 2)));
    expect((await entriesOf(id)).map((each) => each.month)).toEqual([
      addMonths(T, -2),
      addMonths(T, -1),
      T,
    ]);
    expect((await as(adult.user, listRecurringIncome)).find((each) => each.id === id)?.ended).toBe(
      true,
    );

    // Deleted: gone from the list, its entries stay; restored from "Deleted".
    const other = await as(adult.user, (tx) =>
      createRecurringIncome(tx, { name: "Deleting", amount: 2000, memberId: null, startsMonth: T }),
    );
    await as(adult.user, (tx) => deleteRecurringIncome(tx, other));
    expect((await as(adult.user, listRecurringIncome)).map((each) => each.id)).not.toContain(other);
    expect(await entriesOf(other)).toHaveLength(1);
    await runJob(midMonth(addMonths(T, 1)));
    expect(await entriesOf(other)).toHaveLength(1);
    expect((await as(adult.user, listDeleted)).find((each) => each.id === other)).toMatchObject({
      kind: "income",
      label: "Deleting",
    });
    await as(admin.user, (tx) => restoreRecurringIncome(tx, other));
    expect((await as(adult.user, listRecurringIncome)).map((each) => each.id)).toContain(other);
  });

  it("income of someone who left isn't added by the job", async () => {
    const leaving = await fixtures.memberWithLogin(adult.houseId, "adult", "Leaving earner");
    const id = await as(adult.user, (tx) =>
      createRecurringIncome(tx, {
        name: "Leaver",
        amount: 3000,
        memberId: leaving.memberId,
        startsMonth: T,
      }),
    );
    await sql`update identity.members set removed_at = now(), removed_reason = 'removed'
      where id = ${leaving.memberId}`.execute(fixtures.db);
    await runJob(midMonth(addMonths(T, 1)));
    expect((await entriesOf(id)).map((each) => each.month)).toEqual([T]);
  });
});

describe("one-off income and entries", () => {
  it("003 AC-4.3 one-off income counts in its date's month", async () => {
    const id = await as(adult.user, (tx) =>
      addOneOffIncome(tx, {
        amount: "500",
        receivedOn: `${addMonths(T, -1)}-20`,
        memberId: null,
        description: "Bonus",
      }),
    );
    const last = await as(adult.user, (tx) => listMonthIncome(tx, addMonths(T, -1)));
    expect(last.find((entry) => entry.id === id)).toMatchObject({
      source: "one_off",
      amount: 50000,
      name: "Bonus",
      owner: null,
      receivedOn: `${addMonths(T, -1)}-20`,
    });
    // By default: today, the caller's.
    const mine = await as(adult.user, (tx) => addOneOffIncome(tx, { amount: 100 }));
    const now = await as(adult.user, (tx) => listMonthIncome(tx, T));
    expect(now.find((entry) => entry.id === mine)).toMatchObject({
      receivedOn: today,
      memberId: adult.memberId,
    });
  });

  it("003 AC-4.5 an entry can be edited, deleted and restored", async () => {
    const house = await fixtures.moneyHouse("Entries house");
    const month = "2032-09";
    const id = await as(house.user, (tx) =>
      addOneOffIncome(tx, { amount: 10000, receivedOn: `${month}-03`, memberId: null }),
    );
    await as(house.user, (tx) =>
      updateIncomeEntry(tx, id, {
        amount: "120.50",
        receivedOn: `${month}-30`,
        description: "Gift",
      }),
    );
    expect(await as(house.user, (tx) => listMonthIncome(tx, month))).toEqual([
      expect.objectContaining({ id, amount: 12050, receivedOn: `${month}-30`, name: "Gift" }),
    ]);
    expect((await as(house.user, (tx) => getMonthSummary(tx, month))).income).toBe(12050);
    await as(house.user, (tx) => deleteIncomeEntry(tx, id));
    expect(await as(house.user, (tx) => listMonthIncome(tx, month))).toEqual([]);
    expect((await as(house.user, (tx) => getMonthSummary(tx, month))).income).toBe(0);
    expect((await as(house.user, listDeleted)).find((each) => each.id === id)?.kind).toBe(
      "incomeEntry",
    );
    await as(house.user, (tx) => restoreIncomeEntry(tx, id));
    expect((await as(house.user, (tx) => getMonthSummary(tx, month))).income).toBe(12050);
  });
});

describe("the job's switch and schedule", () => {
  it("003 AC-9.5 the job adds nothing in production while finance is off", async () => {
    const house = await fixtures.moneyHouse("Switch house");
    await sql`
      insert into finance.incomes (id, house_id, name, starts_month)
      values (gen_random_uuid(), ${house.houseId}, 'Switch', ${firstDayOf(T)})`.execute(
      fixtures.db,
    );
    await sql`
      insert into finance.income_versions (house_id, income_id, effective_month, amount)
      select ${house.houseId}, id, ${firstDayOf(T)}, 100 from finance.incomes
      where house_id = ${house.houseId}`.execute(fixtures.db);
    const { rows } = await sql<{ enabled: boolean }>`
      select enabled_in_production as enabled from platform.release_switches
      where feature = 'finance'`.execute(fixtures.db);
    expect(rows[0]?.enabled).toBe(false);
    const count = async () => {
      const { rows: entries } = await sql<{ n: number }>`
        select count(*)::int as n from finance.income_entries where house_id = ${house.houseId}`.execute(
        fixtures.db,
      );
      return entries[0]?.n;
    };

    await withSystemTransaction(
      financeIncomeJob(() => "production"),
      fixtures.db,
    );
    expect(await count()).toBe(0);
    await withSystemTransaction(
      financeIncomeJob(() => "test"),
      fixtures.db,
    );
    expect(await count()).toBe(1);
  });

  it("003 AC-4.2 the job is scheduled every hour at minute 5 through platform.call_job", async () => {
    const { rows } = await sql<{ schedule: string; command: string; active: boolean }>`
      select schedule, command, active from cron.job where jobname = 'finance-income'`.execute(
      fixtures.db,
    );
    expect(rows).toEqual([
      {
        schedule: "5 * * * *",
        command: "select platform.call_job_when_due('finance-income')",
        active: true,
      },
    ]);
  });
});

describe("review fixes", () => {
  it("003 AC-4.4 from now on also replaces a later change", async () => {
    const id = await as(adult.user, (tx) =>
      createRecurringIncome(tx, {
        name: "Later change",
        amount: 1000000,
        memberId: null,
        startsMonth: addMonths(T, -3),
      }),
    );
    // A raise from last month on…
    await as(adult.user, (tx) =>
      updateRecurringIncome(
        tx,
        id,
        { amount: 1200000 },
        { scope: "from-now-on", month: addMonths(T, -1) },
      ),
    );
    // …then "from now on" from three months ago: every month from there is ₪11,000,
    // and the next month the job adds is too.
    await as(adult.user, (tx) =>
      updateRecurringIncome(
        tx,
        id,
        { amount: 1100000 },
        { scope: "from-now-on", month: addMonths(T, -2) },
      ),
    );
    await runJob(midMonth(addMonths(T, 1)));
    expect((await entriesOf(id)).map((each) => each.amount)).toEqual([
      1000000, 1100000, 1100000, 1100000, 1100000,
    ]);
  });

  it("an entry whose owner left can still be changed", async () => {
    const leaving = await fixtures.memberWithLogin(adult.houseId, "adult", "Left owner");
    const id = await as(adult.user, (tx) =>
      addOneOffIncome(tx, { amount: 1000, memberId: leaving.memberId }),
    );
    await sql`update identity.members set removed_at = now(), removed_reason = 'left'
      where id = ${leaving.memberId}`.execute(fixtures.db);
    await as(adult.user, (tx) => updateIncomeEntry(tx, id, { amount: 2000 }));
    await expect(
      as(adult.user, (tx) => updateIncomeEntry(tx, id, { memberId: leaving.memberId })),
    ).rejects.toEqual(new FinanceError("invalid-member"));
  });
});
