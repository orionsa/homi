import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withUserTransaction, type SignedInUser } from "@/lib/db/transaction";
import { monthOf, todayIn } from "@/lib/months";
import {
  addRefund,
  archiveTag,
  confirmBillPeriod,
  createBill,
  createExpense,
  createTag,
  deleteExpense,
  deleteTag,
  FinanceError,
  getExpense,
  getTagSummary,
  listDeleted,
  listTags,
  renameTag,
  restoreTag,
  searchTags,
  setExpenseTags,
  unarchiveTag,
  updateExpense,
} from "@/modules/finance";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 003, T020: tags (User Story 6; research R11, R14), as the app calls them.

const fixtures = new Fixtures();
let adult: TestMember & { categories: Record<string, string> };
let other: TestMember & { categories: Record<string, string> };

const T = monthOf(todayIn("Asia/Jerusalem"));
const as = <R>(user: SignedInUser, step: Parameters<typeof withUserTransaction<R>>[1]) =>
  withUserTransaction(user, step, fixtures.db);

beforeAll(async () => {
  requireSupabaseApi();
  adult = await fixtures.moneyHouse("Tags house");
  other = await fixtures.moneyHouse("Other tags house");
});

afterAll(() => fixtures.cleanUp());

describe("tags", () => {
  it("003 AC-6.1 typing suggests unarchived tags and another case picks the same tag", async () => {
    const greece = await as(adult.user, (tx) => createTag(tx, "  Greece   2026 "));
    expect(await as(adult.user, (tx) => createTag(tx, "greece 2026"))).toBe(greece);
    await as(adult.user, (tx) => createTag(tx, "Garden"));
    expect((await as(adult.user, (tx) => searchTags(tx, "gre"))).map((tag) => tag.name)).toEqual([
      "Greece 2026",
    ]);
    expect((await as(adult.user, (tx) => searchTags(tx, "100%"))).length).toBe(0);
    // Another house's tags are never suggested.
    expect(await as(other.user, (tx) => searchTags(tx, "gre"))).toEqual([]);
    await expect(as(adult.user, (tx) => createTag(tx, "x".repeat(41)))).rejects.toThrow();
  });

  it("003 AC-6.2 any number of tags, also on a bill's expense; bills don't pass tags on", async () => {
    const [a, b, c] = await as(adult.user, async (tx) => [
      await createTag(tx, "Tag A"),
      await createTag(tx, "Tag B"),
      await createTag(tx, "Tag C"),
    ]);
    const expenseId = await as(adult.user, (tx) =>
      createExpense(tx, { amount: 100, categoryId: adult.categories.car!, tagIds: [a!, b!, c!] }),
    );
    expect(
      (await as(adult.user, (tx) => getExpense(tx, expenseId))).tags.map((tag) => tag.name),
    ).toEqual(["Tag A", "Tag B", "Tag C"]);
    await as(adult.user, (tx) => setExpenseTags(tx, expenseId, [b!]));
    expect(
      (await as(adult.user, (tx) => getExpense(tx, expenseId))).tags.map((tag) => tag.id),
    ).toEqual([b]);

    const billId = await as(adult.user, (tx) =>
      createBill(tx, {
        name: "Tagged bill",
        amount: 1000,
        categoryId: adult.categories.bills,
        frequency: "monthly",
        firstDueOn: `${T}-01`,
        isFixed: true,
      }),
    );
    const { expenseId: fromBill } = await as(adult.user, (tx) => confirmBillPeriod(tx, billId, T));
    expect((await as(adult.user, (tx) => getExpense(tx, fromBill))).tags).toEqual([]);
    await as(adult.user, (tx) => updateExpense(tx, fromBill, { tagIds: [a!] }));
    expect(
      (await as(adult.user, (tx) => getExpense(tx, fromBill))).tags.map((tag) => tag.id),
    ).toEqual([a]);
    // Another house's tag can't be put on an expense.
    const theirs = await as(other.user, (tx) => createTag(tx, "Theirs"));
    await expect(as(adult.user, (tx) => setExpenseTags(tx, expenseId, [theirs]))).rejects.toEqual(
      new FinanceError("invalid"),
    );
  });

  it("003 AC-6.3 a tag's total by category, month and must, refunds included", async () => {
    const house = await fixtures.moneyHouse("Trip house");
    const trip = await as(house.user, (tx) => createTag(tx, "Trip"));
    const [flight] = await as(house.user, async (tx) => [
      await createExpense(tx, {
        amount: 300000,
        categoryId: house.categories.leisure!,
        isMust: false,
        paidOn: "2031-02-10",
        tagIds: [trip],
      }),
      await createExpense(tx, {
        amount: 120000,
        categoryId: house.categories.housing!,
        paidOn: "2031-05-02",
        tagIds: [trip],
      }),
      await createExpense(tx, {
        amount: 45050,
        categoryId: house.categories.food_out!,
        isMust: false,
        paidOn: "2031-06-20",
        tagIds: [trip],
      }),
      // Not tagged: not counted.
      await createExpense(tx, {
        amount: 999,
        categoryId: house.categories.car!,
        paidOn: "2031-06-20",
      }),
    ]);
    await as(house.user, (tx) => addRefund(tx, flight!, { amount: 60000 }));
    const summary = await as(house.user, (tx) => getTagSummary(tx, trip));
    expect(summary).toMatchObject({
      name: "Trip",
      total: 405050,
      must: 120000,
      niceToHave: 285050,
      byCategory: [
        { categoryId: house.categories.leisure, total: 240000 },
        { categoryId: house.categories.housing, total: 120000 },
        { categoryId: house.categories.food_out, total: 45050 },
      ],
      byMonth: [
        { month: "2031-02", total: 240000 },
        { month: "2031-05", total: 120000 },
        { month: "2031-06", total: 45050 },
      ],
    });
    expect(summary.expenses.find((expense) => expense.id === flight)).toMatchObject({
      amount: 300000,
      refunded: 60000,
      finalCost: 240000,
    });
    // A deleted expense leaves the tag's total.
    await as(house.user, (tx) => deleteExpense(tx, flight!));
    expect((await as(house.user, (tx) => getTagSummary(tx, trip))).total).toBe(165050);
  });

  it("003 AC-6.4 an expense with two tags counts fully in both", async () => {
    const house = await fixtures.moneyHouse("Two tags house");
    const [one, two] = await as(house.user, async (tx) => [
      await createTag(tx, "One"),
      await createTag(tx, "Two"),
    ]);
    await as(house.user, (tx) =>
      createExpense(tx, { amount: 7777, categoryId: house.categories.car!, tagIds: [one!, two!] }),
    );
    expect((await as(house.user, (tx) => getTagSummary(tx, one!))).total).toBe(7777);
    expect((await as(house.user, (tx) => getTagSummary(tx, two!))).total).toBe(7777);
  });

  it("003 AC-6.5 renaming keeps names unique ignoring case", async () => {
    const first = await as(adult.user, (tx) => createTag(tx, "Rename me"));
    await as(adult.user, (tx) => createTag(tx, "Taken name"));
    await expect(as(adult.user, (tx) => renameTag(tx, first, "TAKEN NAME"))).rejects.toEqual(
      new FinanceError("name-taken"),
    );
    await as(adult.user, (tx) => renameTag(tx, first, "Renamed"));
    expect((await as(adult.user, listTags)).find((tag) => tag.id === first)?.name).toBe("Renamed");
    // The same name in another case is fine for the tag itself.
    await as(adult.user, (tx) => renameTag(tx, first, "RENAMED"));
  });

  it("003 AC-6.6 an archived tag isn't suggested but stays on its expenses", async () => {
    const old = await as(adult.user, (tx) => createTag(tx, "Old trip"));
    const expenseId = await as(adult.user, (tx) =>
      createExpense(tx, { amount: 100, categoryId: adult.categories.car!, tagIds: [old] }),
    );
    await as(adult.user, (tx) => archiveTag(tx, old));
    expect(await as(adult.user, (tx) => searchTags(tx, "Old"))).toEqual([]);
    expect(
      (await as(adult.user, (tx) => getExpense(tx, expenseId))).tags.map((tag) => tag.id),
    ).toEqual([old]);
    expect((await as(adult.user, listTags)).find((tag) => tag.id === old)).toMatchObject({
      archived: true,
      expenses: 1,
    });
    expect((await as(adult.user, (tx) => getTagSummary(tx, old))).total).toBe(100);
    await as(adult.user, (tx) => unarchiveTag(tx, old));
    expect((await as(adult.user, (tx) => searchTags(tx, "Old"))).map((tag) => tag.id)).toEqual([
      old,
    ]);
  });

  it("003 AC-6.7 a tag in use can't be deleted", async () => {
    const used = await as(adult.user, (tx) => createTag(tx, "In use"));
    const expenseId = await as(adult.user, (tx) =>
      createExpense(tx, { amount: 100, categoryId: adult.categories.car!, tagIds: [used] }),
    );
    await expect(as(adult.user, (tx) => deleteTag(tx, used))).rejects.toEqual(
      new FinanceError("tag-in-use"),
    );
    await as(adult.user, (tx) => setExpenseTags(tx, expenseId, []));
    await as(adult.user, (tx) => deleteTag(tx, used));
    expect((await as(adult.user, listTags)).map((tag) => tag.id)).not.toContain(used);
    expect((await as(adult.user, listDeleted)).find((each) => each.id === used)?.kind).toBe("tag");
    await as(adult.user, (tx) => restoreTag(tx, used));
    expect((await as(adult.user, listTags)).map((tag) => tag.id)).toContain(used);
  });
});
