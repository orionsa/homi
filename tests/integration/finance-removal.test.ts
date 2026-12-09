import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  withSystemTransaction,
  withUserTransaction,
  type SignedInUser,
} from "@/lib/db/transaction";
import { addMonths, monthOf, todayIn } from "@/lib/months";
import {
  addDueIncomeForAllHouses,
  confirmBillPeriod,
  createBill,
  createRecurringIncome,
  endIncomeOf,
  listBillsNeedingPayer,
  listRecurringIncome,
  updateBill,
} from "@/modules/finance";
import { leaveHouse, removeMember } from "@/modules/identity";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 003, T017 (AC-4.7, AC-4.8; research R9): a member who is removed or
// leaves stops getting recurring income in the same change, and bills they
// paid wait for a new payer.

const fixtures = new Fixtures();
let admin: TestMember;
let houseAdult: TestMember & { categories: Record<string, string> };

const T = monthOf(todayIn("Asia/Jerusalem"));
const as = <R>(user: SignedInUser, step: Parameters<typeof withUserTransaction<R>>[1]) =>
  withUserTransaction(user, step, fixtures.db);

async function incomeOf(name: string) {
  const { rows } = await sql<{ id: string; ends: string | null; entries: number }>`
    select i.id, to_char(i.ends_month, 'YYYY-MM') as ends,
      (select count(*)::int from finance.income_entries e where e.income_id = i.id) as entries
    from finance.incomes i where i.house_id = ${houseAdult.houseId} and i.name = ${name}`.execute(
    fixtures.db,
  );
  return rows[0]!;
}

async function auditActor(incomeId: string) {
  const { rows } = await sql<{ actor: string | null }>`
    select actor_member_id as actor from platform.audit_log
    where table_name = 'finance.incomes' and row_id = ${incomeId} and action = 'update'
    order by id desc limit 1`.execute(fixtures.db);
  return rows[0]?.actor;
}

beforeAll(async () => {
  requireSupabaseApi();
  houseAdult = await fixtures.moneyHouse("Removal house");
  // The house's admin (the fixture's first member is an adult).
  await sql`update identity.members set role = 'admin' where id = ${houseAdult.memberId}`.execute(
    fixtures.db,
  );
  admin = houseAdult;
});

afterAll(() => fixtures.cleanUp());

describe("removing and leaving", () => {
  it("003 AC-4.7 removing or leaving ends the member's income in the same change", async () => {
    // Removed by the admin.
    const removed = await fixtures.memberWithLogin(admin.houseId, "adult", "To be removed");
    await as(admin.user, (tx) =>
      createRecurringIncome(tx, {
        name: "Removed's share",
        amount: 100000,
        memberId: removed.memberId,
        startsMonth: addMonths(T, -1),
      }),
    );
    await as(admin.user, async (tx) => {
      await endIncomeOf(tx, removed.memberId);
      await removeMember(tx, removed.memberId);
    });
    const afterRemoval = await incomeOf("Removed's share");
    expect(afterRemoval.ends).toBe(T);
    expect(afterRemoval.entries).toBe(2);
    expect(await auditActor(afterRemoval.id)).toBe(admin.memberId);

    // Leaving by themself.
    const leaver = await fixtures.memberWithLogin(admin.houseId, "adult", "Leaver");
    await as(admin.user, (tx) =>
      createRecurringIncome(tx, {
        name: "Leaver's share",
        amount: 50000,
        memberId: leaver.memberId,
        startsMonth: T,
        endsMonth: addMonths(T, 6),
      }),
    );
    await as(leaver.user, async (tx) => {
      await endIncomeOf(tx, leaver.memberId);
      await leaveHouse(tx);
    });
    const afterLeaving = await incomeOf("Leaver's share");
    expect(afterLeaving.ends).toBe(T);
    expect(await auditActor(afterLeaving.id)).toBe(leaver.memberId);

    // Nothing is added for them later; household income goes on.
    await withSystemTransaction(
      (tx) => addDueIncomeForAllHouses(tx, new Date(`${addMonths(T, 2)}-15T12:00:00Z`)),
      fixtures.db,
    );
    expect((await incomeOf("Removed's share")).entries).toBe(2);
    expect((await incomeOf("Leaver's share")).entries).toBe(1);
    const listed = await as(admin.user, listRecurringIncome);
    expect(listed.find((income) => income.name === "Removed's share")?.owner?.former).toBe(true);
  });

  it("003 AC-4.8 bills of a removed payer keep counting and wait for a new payer", async () => {
    const payer = await fixtures.memberWithLogin(admin.houseId, "adult", "Old payer");
    const billId = await as(admin.user, (tx) =>
      createBill(tx, {
        name: "Phone",
        amount: 5000,
        categoryId: houseAdult.categories.bills,
        frequency: "monthly",
        firstDueOn: `${T}-01`,
        isFixed: true,
        payerId: payer.memberId,
      }),
    );
    expect((await as(admin.user, listBillsNeedingPayer)).map((bill) => bill.id)).not.toContain(
      billId,
    );
    await as(admin.user, async (tx) => {
      await endIncomeOf(tx, payer.memberId);
      await removeMember(tx, payer.memberId);
    });
    const needing = await as(admin.user, listBillsNeedingPayer);
    expect(needing.find((bill) => bill.id === billId)?.payer?.former).toBe(true);
    // It can still be confirmed, with the former payer.
    const { expenseId } = await as(admin.user, (tx) => confirmBillPeriod(tx, billId, T));
    expect(expenseId).toBeTruthy();

    await as(admin.user, (tx) =>
      updateBill(
        tx,
        billId,
        { payerId: admin.memberId },
        { scope: "from-now-on", dueMonth: addMonths(T, 1) },
      ),
    );
    expect((await as(admin.user, listBillsNeedingPayer)).map((bill) => bill.id)).not.toContain(
      billId,
    );
  });
});
