/**
 * Example shopping for Test House A (spec 005, research R14), so every
 * quickstart scenario can be run on a preview without setting anything up.
 * All names and amounts are made up. Runs after `seedMoney`, in the same
 * transaction.
 *
 * - Supermarket: 15 regular items, and a current list with 8 of them, 3 in
 *   the cart (checked by Adult A).
 * - Two finished Supermarket trips by Admin A: last month (Shufersal) and
 *   this month (Rami Levy). They are the money seed's "Weekly shop" expenses
 *   of those months (paid by Admin A), so money's totals don't change.
 * - A finished quick list by Adult A (Super-Pharm), which is the money
 *   seed's "Pharmacy" expense of last month (Health, paid by Adult A).
 * - A "Pharmacy" list (Health) with 2 regular items and 1 item on its list.
 *
 * Test House B keeps only its Supermarket list, for isolation tests.
 *
 * Running the seed again rebuilds the seed's own rows (same ids): the three
 * finished trips with their items, the quick list, Supermarket's regular
 * items, and the seeded names on Supermarket's current list. These are
 * removed first, with the database's triggers off for that step and for
 * writing the finished trips (a finished trip's items can't otherwise be
 * written), so the seed's own finished trips have no audit-log rows. What
 * the testers did by hand stays: their trips (and the seeded items on them),
 * their stores and lists. The Pharmacy list is made once; after that it is
 * the testers' to change, and a store or regular item they made with a
 * seeded name is used instead of a new one.
 */
import { createHash } from "node:crypto";

import type postgres from "postgres";

import { addMonths, firstDayOf, monthOf, todayIn } from "../src/lib/months.ts";
import { seedMoneyId } from "./seed-money.ts";

export type SeedShoppingMembers = { adminId: string; adultId: string };

/** A fixed id per house and name, so running the seed again updates the same rows. */
export function seedShoppingId(houseId: string, name: string): string {
  const hex = createHash("md5").update(`${houseId}:shopping:${name}`).digest("hex");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `4${hex.slice(13, 16)}`,
    `8${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join("-");
}

type Item = { name: string; group: string; quantity?: string; notMust?: boolean };

/** Supermarket's regular items, in their order. */
const SUPERMARKET_REGULARS: Item[] = [
  { name: "Milk", group: "dairy", quantity: "2" },
  { name: "Eggs", group: "dairy", quantity: "12" },
  { name: "Cottage cheese", group: "dairy" },
  { name: "Yogurt", group: "dairy", quantity: "4" },
  { name: "Bread", group: "bakery" },
  { name: "Pita", group: "bakery", quantity: "1 pack" },
  { name: "Cucumbers", group: "produce", quantity: "1 kg" },
  { name: "Tomatoes", group: "produce", quantity: "1 kg" },
  { name: "Bananas", group: "produce" },
  { name: "Chicken breast", group: "meat_fish" },
  { name: "Rice", group: "pantry" },
  { name: "Hummus", group: "pantry" },
  { name: "Toilet paper", group: "cleaning" },
  { name: "Dish soap", group: "cleaning" },
  { name: "Bamba", group: "snacks", notMust: true },
];

/** Which of them are on the current list, and which are in the cart. */
const ON_THE_LIST = [
  "Milk",
  "Eggs",
  "Bread",
  "Cucumbers",
  "Tomatoes",
  "Hummus",
  "Toilet paper",
  "Bamba",
];
const IN_THE_CART = ["Milk", "Bread", "Cucumbers"];

const PHARMACY_REGULARS: Item[] = [
  { name: "Toothpaste", group: "personal_care" },
  { name: "Plasters", group: "personal_care" },
];

/** A finished trip and what was on it. */
type Finished = {
  key: string;
  month: "L" | "T";
  day: number;
  by: "admin" | "adult";
  store: string;
  /** The money seed's expense it is (seed-money.ts EXPENSES key). */
  expense: string;
  amount: number;
  bought: Item[];
  notBought?: Item[];
};

const FINISHED: Finished[] = [
  {
    key: "trip-l",
    month: "L",
    day: 3,
    by: "admin",
    store: "Shufersal",
    expense: "l-super-1",
    amount: 45230,
    bought: [
      { name: "Milk", group: "dairy", quantity: "2" },
      { name: "Eggs", group: "dairy", quantity: "12" },
      { name: "Bread", group: "bakery" },
      { name: "Chicken breast", group: "meat_fish" },
      { name: "Rice", group: "pantry" },
      { name: "Dish soap", group: "cleaning" },
    ],
    notBought: [{ name: "Yogurt", group: "dairy", quantity: "4" }],
  },
  {
    key: "trip-t",
    month: "T",
    day: 2,
    by: "admin",
    store: "Rami Levy",
    expense: "t-super",
    amount: 51240,
    bought: [
      { name: "Milk", group: "dairy", quantity: "2" },
      { name: "Cottage cheese", group: "dairy" },
      { name: "Pita", group: "bakery", quantity: "1 pack" },
      { name: "Bananas", group: "produce" },
      { name: "Hummus", group: "pantry" },
      { name: "Toilet paper", group: "cleaning" },
    ],
  },
];

export async function seedShopping(
  tx: postgres.TransactionSql,
  houseId: string,
  members: SeedShoppingMembers,
  today: string = todayIn("Asia/Jerusalem"),
): Promise<void> {
  const id = (name: string) => seedShoppingId(houseId, name);
  const moneyId = (name: string) => seedMoneyId(houseId, name);
  const who = (by: "admin" | "adult") => (by === "admin" ? members.adminId : members.adultId);
  const T = monthOf(today);
  const L = addMonths(T, -1);
  // A time in the house's time zone (Israel), summer or winter, as an instant.
  const at = async (month: "L" | "T", day: number, hour: number): Promise<Date> => {
    const local = `${firstDayOf(month === "L" ? L : T).slice(0, 8)}${String(day).padStart(2, "0")} ${String(hour).padStart(2, "0")}:00`;
    const [row] = await tx<{ at: Date }[]>`
      select (${local}::timestamp at time zone 'Asia/Jerusalem') as at`;
    return row!.at;
  };
  const category = async (key: string) => {
    const [row] = await tx<{ id: string }[]>`
      select id from finance.categories
      where house_id = ${houseId} and default_key = ${key} and deleted_at is null`;
    return row!.id;
  };
  const [main] = await tx<{ id: string }[]>`
    select id from shopping.lists where house_id = ${houseId} and is_main`;
  const mainList = main!.id;
  const pharmacyList = id("list-pharmacy");
  const quickList = id("list-quick");
  const quickTrip = id("trip-quick");
  const seededTrips = [...FINISHED.map((trip) => id(trip.key)), quickTrip];
  const supermarketRegulars = SUPERMARKET_REGULARS.map((item) => id(`regular-${item.name}`));

  // 1. Remove what an earlier run left (triggers off for this step). Only the
  // seed's own rows: trips the testers finished, and what's on them, stay.
  await tx`set local session_replication_role = replica`;
  await tx`
    delete from shopping.trip_items
    where house_id = ${houseId} and trip_id = any(${seededTrips}::uuid[])`;
  // Supermarket's current list: the seeded names are the seed's, even if
  // added again by hand, so the list always ends up as described above.
  await tx`
    delete from shopping.trip_items where house_id = ${houseId}
      and name_key = any(${ON_THE_LIST.map((name) => name.toLowerCase())}::text[])
      and trip_id in (select id from shopping.trips
        where list_id = ${mainList} and finished_at is null and deleted_at is null)`;
  await tx`
    update shopping.trip_items set regular_item_id = null
    where house_id = ${houseId} and regular_item_id = any(${supermarketRegulars}::uuid[])`;
  await tx`
    delete from shopping.trips where house_id = ${houseId} and id = any(${seededTrips}::uuid[])`;
  await tx`
    delete from shopping.regular_items
    where house_id = ${houseId} and id = any(${supermarketRegulars}::uuid[])`;
  await tx`delete from shopping.lists where house_id = ${houseId} and id = ${quickList}`;

  // 2. The stores, and the finished trips with their items, linked to the
  // money seed's expenses (still with triggers off: a finished trip's items
  // can't otherwise be written).
  // A store of the same name the testers made (or kept) is used as it is.
  const stores = new Map<string, string>();
  for (const store of ["Shufersal", "Rami Levy", "Super-Pharm"]) {
    const [existing] = await tx<{ id: string }[]>`
      select id from finance.stores
      where house_id = ${houseId} and lower(name) = lower(${store}) and deleted_at is null`;
    if (existing) {
      await tx`update finance.stores set hidden = false where id = ${existing.id}`;
      stores.set(store, existing.id);
      continue;
    }
    await tx`
      insert into finance.stores (id, house_id, name) values (${id(`store-${store}`)}, ${houseId}, ${store})
      on conflict (id) do update set name = excluded.name, hidden = false, deleted_at = null`;
    stores.set(store, id(`store-${store}`));
  }
  const supermarket = await category("supermarket");
  for (const trip of FINISHED) {
    const tripId = id(trip.key);
    const expenseId = moneyId(`expense-${trip.expense}`);
    const storeId = stores.get(trip.store)!;
    // The expense's own day (money's seed), even when that's later this month.
    const day = trip.day;
    await tx`
      insert into shopping.trips
        (id, house_id, list_id, started_at, finished_at, finished_by, store_id, category_id,
         must_amount, not_must_amount, must_expense_id, created_by)
      values (${tripId}, ${houseId}, ${mainList}, ${await at(trip.month, Math.max(1, day - 3), 9)},
              ${await at(trip.month, day, 18)}, ${who(trip.by)}, ${storeId}, ${supermarket},
              ${trip.amount}, 0, ${expenseId}, ${who(trip.by)})`;
    await tx`
      update finance.expenses set source = 'shopping', source_id = ${tripId}, store_id = ${storeId}
      where id = ${expenseId}`;
    const items = [
      ...trip.bought.map((item) => ({ ...item, bought: true })),
      ...(trip.notBought ?? []).map((item) => ({ ...item, bought: false })),
    ];
    for (const item of items) {
      await tx`
        insert into shopping.trip_items
          (id, house_id, trip_id, name, group_key, quantity, is_not_must, checked_at, checked_by, created_by)
        values (${id(`${trip.key}-${item.name}`)}, ${houseId}, ${tripId}, ${item.name}, ${item.group},
                ${item.quantity ?? null}, ${item.notMust ?? false},
                ${item.bought ? await at(trip.month, day, 18) : null},
                ${item.bought ? who(trip.by) : null}, ${who(trip.by)})`;
    }
  }
  // The finished quick list: last month's "Pharmacy" expense (Health).
  const health = await category("health");
  await tx`
    insert into shopping.lists (id, house_id, kind, name, archived_at, created_by)
    values (${quickList}, ${houseId}, 'quick', 'Before the trip', ${await at("L", 20, 12)}, ${members.adultId})`;
  await tx`
    insert into shopping.trips
      (id, house_id, list_id, started_at, finished_at, finished_by, store_id, category_id,
       must_amount, not_must_amount, must_expense_id, created_by)
    values (${quickTrip}, ${houseId}, ${quickList}, ${await at("L", 19, 20)}, ${await at("L", 20, 12)},
            ${members.adultId}, ${stores.get("Super-Pharm")!}, ${health}, 12000, 0,
            ${moneyId("expense-l-pharmacy")}, ${members.adultId})`;
  await tx`
    update finance.expenses set source = 'shopping', source_id = ${quickTrip},
      store_id = ${stores.get("Super-Pharm")!}
    where id = ${moneyId("expense-l-pharmacy")}`;
  for (const name of ["Sunscreen", "Insect repellent"]) {
    await tx`
      insert into shopping.trip_items
        (id, house_id, trip_id, name, group_key, checked_at, checked_by, created_by)
      values (${id(`trip-quick-${name}`)}, ${houseId}, ${quickTrip}, ${name}, 'personal_care',
              ${await at("L", 20, 12)}, ${members.adultId}, ${members.adultId})`;
  }

  // 3. The rest with the database's rules on.
  await tx`set local session_replication_role = origin`;
  // A regular item of the same name the testers made is kept, and linked to.
  const regulars = new Map<string, string>();
  for (const [index, item] of SUPERMARKET_REGULARS.entries()) {
    await tx`
      insert into shopping.regular_items
        (id, house_id, list_id, name, group_key, default_quantity, is_not_must, sort_order)
      values (${id(`regular-${item.name}`)}, ${houseId}, ${mainList}, ${item.name}, ${item.group},
              ${item.quantity ?? null}, ${item.notMust ?? false}, ${index + 1})
      on conflict do nothing`;
    const [row] = await tx<{ id: string }[]>`
      select id from shopping.regular_items
      where list_id = ${mainList} and name_key = lower(${item.name}) and deleted_at is null`;
    regulars.set(item.name, row!.id);
  }
  const [current] = await tx<{ id: string }[]>`
    select id from shopping.trips
    where list_id = ${mainList} and finished_at is null and deleted_at is null`;
  // New ids each run: an earlier run's items may now be on a trip the
  // testers finished, and stay there.
  for (const name of ON_THE_LIST) {
    const item = SUPERMARKET_REGULARS.find((regular) => regular.name === name)!;
    const inCart = IN_THE_CART.includes(name);
    await tx`
      insert into shopping.trip_items
        (house_id, trip_id, name, group_key, quantity, is_not_must, regular_item_id,
         checked_at, checked_by)
      values (${houseId}, ${current!.id}, ${item.name}, ${item.group},
              ${item.quantity ?? null}, ${item.notMust ?? false}, ${regulars.get(name)!},
              ${inCart ? new Date() : null}, ${inCart ? members.adultId : null})`;
  }

  // The Pharmacy list (Health), after Supermarket, with its current list.
  // Made once: skipped if it's there already (even deleted), or if the
  // testers made a list of that name themselves.
  const [made] = await tx`select 1 from shopping.lists where id = ${pharmacyList}`;
  if (made) return;
  const [pharmacy] = await tx<{ id: string }[]>`
    insert into shopping.lists (id, house_id, kind, name, category_id, sort_order)
    values (${pharmacyList}, ${houseId}, 'recurring', 'Pharmacy', ${health}, 1)
    on conflict do nothing returning id`;
  if (!pharmacy) return;
  for (const [index, item] of PHARMACY_REGULARS.entries()) {
    await tx`
      insert into shopping.regular_items (id, house_id, list_id, name, group_key, sort_order)
      values (${id(`pharmacy-${item.name}`)}, ${houseId}, ${pharmacyList}, ${item.name}, ${item.group}, ${index + 1})`;
  }
  const pharmacyTrip = id("trip-pharmacy");
  await tx`insert into shopping.trips (id, house_id, list_id) values (${pharmacyTrip}, ${houseId}, ${pharmacyList})`;
  await tx`
    insert into shopping.trip_items (id, house_id, trip_id, name, group_key, regular_item_id)
    values (${id("pharmacy-current-Toothpaste")}, ${houseId}, ${pharmacyTrip}, 'Toothpaste',
            'personal_care', ${id("pharmacy-Toothpaste")})`;
}
