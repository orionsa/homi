import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { SignedInUser } from "@/lib/db/transaction";
import { withUserTransaction } from "@/lib/db/transaction";
import { deleteCategory, findDefaultCategory, setUpHouseMoney } from "@/modules/finance";
import { createHouse } from "@/modules/identity";
import { nameKey, normalizeName, setUpHouseShopping, ShoppingError } from "@/modules/shopping";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 005, T004: the Supermarket list of a house made through the app, as the
// new-house action makes it (research R6), and the module's name rule against
// the database's (research R3).

const fixtures = new Fixtures();
let creator: SignedInUser;
let houseId: string;

const as = <T>(user: SignedInUser, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(user, step, fixtures.db);

type MainList = { category: string | null; currentTrips: number };

async function mainLists(house: string): Promise<MainList[]> {
  const { rows } = await sql<MainList>`
    select c.default_key as category,
      (select count(*)::int from shopping.trips t
       where t.list_id = l.id and t.finished_at is null and t.deleted_at is null) as "currentTrips"
    from shopping.lists l
    left join finance.categories c on c.id = l.category_id
    where l.house_id = ${house} and l.is_main`.execute(fixtures.db);
  return rows;
}

beforeAll(async () => {
  requireSupabaseApi();
  creator = await fixtures.loginWithoutHouse();
  await fixtures.allowHouseCreation(creator.email!);
});

afterAll(() => fixtures.cleanUp());

describe("the Supermarket list of a new house (research R6)", () => {
  it("005 AC-3.7 a new house gets a Supermarket list with its category and a current list", async () => {
    // As the new-house action does: the house, its money basics, its list, in one change.
    ({ houseId } = await as(creator, async (tx) => {
      const created = await createHouse(tx, {
        name: "Shopping house",
        displayName: "Dana",
        color: 1,
      });
      await setUpHouseMoney(tx);
      await setUpHouseShopping(tx);
      return created;
    }));
    fixtures.trackHouse(houseId);

    expect(await mainLists(houseId)).toEqual([{ category: "supermarket", currentTrips: 1 }]);
  });

  it("005 AC-3.7 setting it up again adds nothing", async () => {
    await as(creator, setUpHouseShopping);
    expect(await mainLists(houseId)).toEqual([{ category: "supermarket", currentTrips: 1 }]);
  });

  it("005 AC-3.7 a house without a Supermarket category gets a list with no category", async () => {
    const member: TestMember = await fixtures.moneyHouse("No supermarket house");
    await as(member.user, async (tx) => {
      const supermarket = await findDefaultCategory(tx, "supermarket");
      const other = await findDefaultCategory(tx, "other");
      await deleteCategory(tx, supermarket!, other!);
    });
    expect(await as(member.user, (tx) => findDefaultCategory(tx, "supermarket"))).toBeNull();

    await as(member.user, setUpHouseShopping);
    expect(await mainLists(member.houseId)).toEqual([{ category: null, currentTrips: 1 }]);
  });

  it("finds a default category only in the caller's own house", async () => {
    const member = await fixtures.moneyHouse("Category house");
    const own = await as(member.user, (tx) => findDefaultCategory(tx, "supermarket"));
    expect(own).toBe(member.categories.supermarket);
    const mine = await as(creator, (tx) => findDefaultCategory(tx, "supermarket"));
    expect(mine).not.toBe(own);
  });

  it("refuses someone without a house", async () => {
    const newcomer = await fixtures.loginWithoutHouse();
    await expect(as(newcomer, setUpHouseShopping)).rejects.toEqual(
      new ShoppingError("not-allowed"),
    );
  });
});

describe("names (research R3)", () => {
  it("the module's name key is the database's name_key", async () => {
    const names = [
      "Milk",
      "Oat milk",
      "חלב",
      "גבינה צהובה",
      "Coca-Cola 1.5L",
      "Crème fraîche",
      "ÉCLAIRS",
      "Straße",
    ];
    const { rows: trips } = await sql<{ id: string }>`
      select id from shopping.trips where house_id = ${houseId}`.execute(fixtures.db);
    const { rows } = await sql<{ name: string; name_key: string }>`
      insert into shopping.trip_items (house_id, trip_id, name, group_key)
      select ${houseId}, ${trips[0]!.id}, n, 'other' from unnest(${names}::text[]) as n
      returning name, name_key`.execute(fixtures.db);
    expect(rows).toHaveLength(names.length);
    for (const { name, name_key } of rows) {
      expect(nameKey(name), name).toBe(name_key);
    }
  });

  it("a name the module normalises is one the database accepts", async () => {
    const typed = [
      "  Oat milk ",
      "Oat\tmilk",
      "Oat\u00a0milk",
      "Oat\u3000milk",
      "Oat\u0085milk",
      "\u001fOat\u001cmilk\u001e",
      "\u000bOat\u000cmilk\n",
      "Oat\u2003\u2003milk",
      "Oat\ufeffmilk",
    ];
    for (const name of typed) {
      const normalized = normalizeName(name);
      const { rows } = await sql<{ ok: boolean }>`
        select shopping.is_normalised_name(${normalized}, 60) as ok`.execute(fixtures.db);
      expect(rows[0]?.ok, JSON.stringify(name)).toBe(true);
    }
  });
});
