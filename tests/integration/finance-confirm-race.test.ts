import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";

import { createDb } from "@/lib/db/client";
import { withUserTransaction } from "@/lib/db/transaction";
import { monthOf, todayIn } from "@/lib/months";
import { confirmBillPeriod, createBill } from "@/modules/finance";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 003, T011 (SC-004; research R6): two adults tap "Paid" on the same
// payment at the same moment, from two phones (two database connections).
// Exactly one expense is made; the other tap is told it's already paid.

const fixtures = new Fixtures();
const secondPhone = createDb({ connectionString: inject("databaseUrl") });
let adult: TestMember & { categories: Record<string, string> };
let admin: TestMember;

beforeAll(async () => {
  requireSupabaseApi();
  adult = await fixtures.moneyHouse("Race house");
  admin = await fixtures.memberWithLogin(adult.houseId, "admin", "Race admin");
});

afterAll(async () => {
  await fixtures.cleanUp();
  await secondPhone.destroy();
});

describe("confirming at the same moment", () => {
  it("SC-004 two confirmations at once make one expense", async () => {
    const month = monthOf(todayIn("Asia/Jerusalem"));
    const billId = await withUserTransaction(
      adult.user,
      (tx) =>
        createBill(tx, {
          name: "Rent",
          amount: 500000,
          categoryId: adult.categories.housing,
          frequency: "monthly",
          firstDueOn: `${month}-01`,
          isFixed: true,
        }),
      fixtures.db,
    );

    for (let round = 0; round < 3; round += 1) {
      const results = await Promise.all([
        withUserTransaction(adult.user, (tx) => confirmBillPeriod(tx, billId, month), fixtures.db),
        withUserTransaction(admin.user, (tx) => confirmBillPeriod(tx, billId, month), secondPhone),
      ]);
      expect(new Set(results.map((result) => result.expenseId)).size).toBe(1);
      if (round === 0) {
        expect(results.map((result) => result.alreadyPaid).sort()).toEqual([false, true]);
      } else {
        expect(results.every((result) => result.alreadyPaid)).toBe(true);
      }
    }
    const { rows } = await sql<{ n: number }>`
      select count(*)::int as n from finance.expenses
      where house_id = ${adult.houseId} and source = 'recurring'`.execute(fixtures.db);
    expect(rows[0]?.n).toBe(1);
  });
});
