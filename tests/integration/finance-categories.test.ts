import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { SignedInUser } from "@/lib/db/transaction";
import { withUserTransaction } from "@/lib/db/transaction";
import {
  createBill,
  createCategory,
  createExpense,
  DEFAULT_CATEGORY_KEYS,
  deleteCategory,
  deleteExpense,
  FinanceError,
  getBill,
  getExpense,
  getMonthSummary,
  listCategories,
  listDeleted,
  reorderCategories,
  restoreCategory,
  restoreExpense,
  setCategoryHidden,
  setUpHouseMoney,
  updateCategory,
} from "@/modules/finance";
import { createHouse } from "@/modules/identity";

import { Fixtures, requireSupabaseApi } from "./fixtures";

// Spec 003, T003: the finance module's first functions, as the app calls them
// (inside a user transaction): a new house's default categories (AC-7.1).

const fixtures = new Fixtures();
let creator: SignedInUser;
let newcomer: SignedInUser;
let houseId: string;

const as = <T>(user: SignedInUser, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(user, step, fixtures.db);

beforeAll(async () => {
  requireSupabaseApi();
  creator = await fixtures.loginWithoutHouse();
  await fixtures.allowHouseCreation(creator.email!);
  newcomer = await fixtures.loginWithoutHouse();
  // As the new-house action does it: create the house, then its money basics,
  // in one transaction.
  ({ houseId } = await as(creator, async (tx) => {
    const created = await createHouse(tx, { name: "Money house", displayName: "Me", color: 1 });
    await setUpHouseMoney(tx);
    return created;
  }));
  fixtures.trackHouse(houseId);
});

afterAll(() => fixtures.cleanUp());

describe("a new house's categories", () => {
  it("003 AC-7.1 a new house gets the 14 default categories in order, translated", async () => {
    const categories = await as(creator, (tx) => listCategories(tx));
    expect(categories.map((category) => category.defaultKey)).toEqual([...DEFAULT_CATEGORY_KEYS]);
    // No name of their own: the page shows the translation of the key, in
    // the person's language (the messages are checked in schemas.test.ts).
    expect(categories.every((category) => category.name === null)).toBe(true);
    expect(categories.every((category) => category.emoji !== "" && category.color >= 1)).toBe(true);
  });

  it("decision 91 the 14 default categories each have a colour of their own", async () => {
    const categories = await as(creator, (tx) => listCategories(tx, { includeHidden: true }));
    const colours = categories.map((category) => category.color);
    expect(new Set(colours).size).toBe(colours.length);
    expect(colours.every((colour) => colour >= 1 && colour <= 24)).toBe(true);
  });

  it("setting up the money basics twice adds nothing", async () => {
    await as(creator, setUpHouseMoney);
    const { rows } = await sql<{ n: number }>`
      select count(*)::int as n from finance.categories where house_id = ${houseId}`.execute(
      fixtures.db,
    );
    expect(rows[0]?.n).toBe(14);
  });

  it("hidden categories are left out unless asked for", async () => {
    await sql`
      update finance.categories set hidden = true
      where house_id = ${houseId} and default_key = 'loans'`.execute(fixtures.db);
    const offered = await as(creator, (tx) => listCategories(tx));
    expect(offered.map((category) => category.defaultKey)).not.toContain("loans");
    const all = await as(creator, (tx) => listCategories(tx, { includeHidden: true }));
    expect(all).toHaveLength(14);
    expect(all.find((category) => category.defaultKey === "loans")?.hidden).toBe(true);
  });

  it("a newcomer is refused", async () => {
    await expect(as(newcomer, setUpHouseMoney)).rejects.toEqual(new FinanceError("not-allowed"));
    await expect(as(newcomer, (tx) => listCategories(tx))).rejects.toEqual(
      new FinanceError("not-allowed"),
    );
  });
});

describe("the house's own categories (T022)", () => {
  it("003 AC-7.2 a new or renamed category keeps its name in both languages", async () => {
    const pets = await as(creator, (tx) =>
      createCategory(tx, { name: "  Pets  ", emoji: "🐶", color: 15 }),
    );
    const all = await as(creator, (tx) => listCategories(tx, { includeHidden: true }));
    expect(all.at(-1)).toMatchObject({
      id: pets,
      name: "Pets",
      defaultKey: null,
      emoji: "🐶",
      color: 15,
    });

    // Not another category's name, ignoring case, nor a default name in either language.
    for (const name of ["pets", "Car", "רכב"]) {
      await expect(
        as(creator, (tx) => createCategory(tx, { name, emoji: "🐱", color: 1 })),
      ).rejects.toEqual(new FinanceError("name-taken"));
    }
    // A default category renamed shows its new name; given its own name back, it's translated again.
    const foodOut = all.find((category) => category.defaultKey === "food_out")!;
    await as(creator, (tx) => updateCategory(tx, foodOut.id, { name: "Restaurants" }));
    expect(
      (await as(creator, (tx) => listCategories(tx))).find((c) => c.id === foodOut.id)?.name,
    ).toBe("Restaurants");
    await as(creator, (tx) => updateCategory(tx, foodOut.id, { name: "אוכל בחוץ" }));
    expect(
      (await as(creator, (tx) => listCategories(tx))).find((c) => c.id === foodOut.id)?.name,
    ).toBeNull();
    await expect(
      as(creator, (tx) => updateCategory(tx, foodOut.id, { emoji: "two 🍕🍕" })),
    ).rejects.toThrow();
  });

  it("003 AC-7.3 reordering changes pickers and ties", async () => {
    const before = await as(creator, (tx) => listCategories(tx, { includeHidden: true }));
    const reversed = [...before].reverse().map((category) => category.id);
    await as(creator, (tx) => reorderCategories(tx, reversed));
    const after = await as(creator, (tx) => listCategories(tx, { includeHidden: true }));
    expect(after.map((category) => category.id)).toEqual(reversed);
    // A tie in a month's totals follows the new order.
    const [first, second] = [reversed[0]!, reversed[1]!];
    await as(creator, async (tx) => {
      await createExpense(tx, { amount: 500, categoryId: second, paidOn: "2033-01-02" });
      await createExpense(tx, { amount: 500, categoryId: first, paidOn: "2033-01-03" });
    });
    const summary = await as(creator, (tx) => getMonthSummary(tx, "2033-01"));
    expect(summary.categories.map((each) => each.categoryId)).toEqual([first, second]);
    // Not every category, or one twice: refused.
    await expect(as(creator, (tx) => reorderCategories(tx, reversed.slice(1)))).rejects.toEqual(
      new FinanceError("invalid"),
    );
  });

  it("003 AC-7.4 a hidden category stays on expenses and in totals", async () => {
    const car = (await as(creator, (tx) => listCategories(tx))).find(
      (c) => c.defaultKey === "car",
    )!;
    const expenseId = await as(creator, (tx) =>
      createExpense(tx, { amount: 1234, categoryId: car.id, paidOn: "2033-02-02" }),
    );
    await as(creator, (tx) => setCategoryHidden(tx, car.id, true));
    expect((await as(creator, (tx) => listCategories(tx))).map((c) => c.id)).not.toContain(car.id);
    expect((await as(creator, (tx) => getExpense(tx, expenseId))).categoryId).toBe(car.id);
    expect((await as(creator, (tx) => getMonthSummary(tx, "2033-02"))).categories).toEqual([
      { categoryId: car.id, total: 1234, notYetReal: 0 },
    ]);
    await as(creator, (tx) => setCategoryHidden(tx, car.id, false));
    expect((await as(creator, (tx) => listCategories(tx))).map((c) => c.id)).toContain(car.id);
  });

  it("003 AC-7.5 deleting a category in use moves everything first", async () => {
    const all = await as(creator, (tx) => listCategories(tx, { includeHidden: true }));
    const gifts = all.find((category) => category.defaultKey === "gifts_events")!;
    const other = all.find((category) => category.defaultKey === "other")!;
    const [kept, deletedOne] = await as(creator, async (tx) => [
      await createExpense(tx, { amount: 100, categoryId: gifts.id, paidOn: "2033-03-03" }),
      await createExpense(tx, { amount: 200, categoryId: gifts.id, paidOn: "2033-03-04" }),
    ]);
    await as(creator, (tx) => deleteExpense(tx, deletedOne!));
    const billId = await as(creator, (tx) =>
      createBill(tx, {
        name: "Gift box",
        amount: 3000,
        categoryId: gifts.id,
        frequency: "monthly",
        firstDueOn: "2033-03-01",
        isFixed: true,
      }),
    );
    await expect(as(creator, (tx) => deleteCategory(tx, gifts.id))).rejects.toEqual(
      new FinanceError("category-in-use"),
    );
    await as(creator, (tx) => deleteCategory(tx, gifts.id, other.id));
    expect((await as(creator, (tx) => getExpense(tx, kept!))).categoryId).toBe(other.id);
    await as(creator, (tx) => restoreExpense(tx, deletedOne!));
    expect((await as(creator, (tx) => getExpense(tx, deletedOne!))).categoryId).toBe(other.id);
    expect((await as(creator, (tx) => getBill(tx, billId))).categoryId).toBe(other.id);
    // Each move is in the audit log.
    const { rows } = await sql<{ n: number }>`
      select count(*)::int as n from platform.audit_log
      where table_name = 'finance.expenses' and action = 'update'
        and row_id = any(${[kept!, deletedOne!]}::uuid[])
        and after->>'category_id' = ${other.id}`.execute(fixtures.db);
    expect(rows[0]?.n).toBe(2);
    expect((await as(creator, listDeleted)).find((each) => each.id === gifts.id)).toMatchObject({
      kind: "category",
      defaultKey: "gifts_events",
    });

    // An empty category is deleted at once, and can be restored.
    const empty = await as(creator, (tx) =>
      createCategory(tx, { name: "Empty", emoji: "📦", color: 16 }),
    );
    await as(creator, (tx) => deleteCategory(tx, empty));
    await as(creator, (tx) => restoreCategory(tx, empty));
    expect((await as(creator, (tx) => listCategories(tx))).map((c) => c.id)).toContain(empty);
  });

  it("decision 91 no two categories share a colour, and a house has at most 24", async () => {
    const colours = async () =>
      (await as(creator, (tx) => listCategories(tx, { includeHidden: true }))).map(
        (category) => category.color,
      );
    const free = async () => {
      const used = await colours();
      return Array.from({ length: 24 }, (_, n) => n + 1).find((n) => !used.includes(n))!;
    };
    const taken = (await colours())[0]!;
    // Adding or recolouring to a colour another category has is refused.
    await expect(
      as(creator, (tx) => createCategory(tx, { name: "Same colour", emoji: "🎨", color: taken })),
    ).rejects.toEqual(new FinanceError("color-taken"));
    const mine = await as(creator, async (tx) =>
      createCategory(tx, { name: "Colour test", emoji: "🎨", color: await free() }),
    );
    await expect(as(creator, (tx) => updateCategory(tx, mine, { color: taken }))).rejects.toEqual(
      new FinanceError("color-taken"),
    );

    // Deleted, its colour is free for another; restored, it gets a free one.
    const own = (await colours()).at(-1)!;
    await as(creator, (tx) => deleteCategory(tx, mine));
    const thief = await as(creator, (tx) =>
      createCategory(tx, { name: "Took the colour", emoji: "🎨", color: own }),
    );
    await as(creator, (tx) => restoreCategory(tx, mine));
    const after = await colours();
    expect(new Set(after).size).toBe(after.length);
    expect(after).toContain(own);

    // Fill every colour: the 25th is refused, whatever colour it asks for.
    let n = 0;
    while ((await colours()).length < 24) {
      const colour = await free();
      await as(creator, (tx) =>
        createCategory(tx, { name: `Filler ${(n += 1)}`, emoji: "🎨", color: colour }),
      );
    }
    await expect(
      as(creator, (tx) => createCategory(tx, { name: "One too many", emoji: "🎨", color: 1 })),
    ).rejects.toEqual(new FinanceError("too-many-categories"));
    void thief;
  });
});
