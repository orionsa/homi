import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { SignedInUser } from "@/lib/db/transaction";
import { withUserTransaction } from "@/lib/db/transaction";
import {
  DEFAULT_CATEGORY_KEYS,
  FinanceError,
  listCategories,
  setUpHouseMoney,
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
