import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withUserTransaction, type SignedInUser } from "@/lib/db/transaction";
import { addMonths, monthOf, todayIn } from "@/lib/months";
import { listBills, listRecurringIncome, saveMoneyBasics } from "@/modules/finance";
import { getSetupChecklist } from "@/modules/identity";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";
import { sql } from "kysely";

// Spec 003, T024: "Money basics" (User Story 8).

const fixtures = new Fixtures();
let admin: TestMember & { categories: Record<string, string> };
let adult: TestMember;

const T = monthOf(todayIn("Asia/Jerusalem"));
const as = <R>(user: SignedInUser, step: Parameters<typeof withUserTransaction<R>>[1]) =>
  withUserTransaction(user, step, fixtures.db);

beforeAll(async () => {
  requireSupabaseApi();
  admin = await fixtures.moneyHouse("Basics house");
  await sql`update identity.members set role = 'admin' where id = ${admin.memberId}`.execute(
    fixtures.db,
  );
  adult = await fixtures.memberWithLogin(admin.houseId, "adult", "Basics adult");
});

afterAll(() => fixtures.cleanUp());

describe("Money basics", () => {
  it("003 AC-8.3 filled-in lines become income and bills, empty ones are ignored", async () => {
    const firstDueOn = `${addMonths(T, 1)}-10`;
    const bill = (name: string, amount: string, extra: object = {}) => ({
      name,
      amount,
      categoryId: admin.categories.housing!,
      frequency: "monthly",
      isFixed: true,
      counting: "paid_month",
      spreadSide: null,
      firstDueOn,
      ...extra,
    });
    expect(await as(admin.user, getSetupChecklist)).toContain("money");
    const saved = await as(admin.user, (tx) =>
      saveMoneyBasics(tx, {
        contributions: [
          { memberId: admin.memberId, name: "Admin's contribution", amount: "12,000" },
          { memberId: adult.memberId, name: "Adult's contribution", amount: " " },
        ],
        bills: [
          bill("Mortgage", "4200"),
          bill("City tax", ""),
          bill("Electricity", "840", {
            categoryId: admin.categories.bills,
            frequency: "bimonthly",
            isFixed: false,
            counting: "spread",
            spreadSide: "before",
          }),
        ],
      }),
    );
    expect(saved).toEqual({ incomes: 1, bills: 2 });

    const incomes = await as(admin.user, listRecurringIncome);
    expect(incomes).toEqual([
      expect.objectContaining({
        name: "Admin's contribution",
        amount: 1200000,
        memberId: admin.memberId,
        startsMonth: T,
      }),
    ]);
    const bills = await as(admin.user, listBills);
    expect(bills.map((each) => each.name).sort()).toEqual(["Electricity", "Mortgage"]);
    expect(bills.find((each) => each.name === "Electricity")).toMatchObject({
      amount: 84000,
      frequency: "bimonthly",
      isFixed: false,
      counting: "spread",
      spreadSide: "before",
      nextDueOn: firstDueOn,
    });
    // The step is finished.
    expect(await as(admin.user, getSetupChecklist)).not.toContain("money");
  });

  it("an adult can't save Money basics", async () => {
    await expect(
      as(adult.user, (tx) => saveMoneyBasics(tx, { contributions: [], bills: [] })),
    ).rejects.toThrow();
  });
});
