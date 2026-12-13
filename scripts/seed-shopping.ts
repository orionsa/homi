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
 * Running the seed again rebuilds exactly this (same ids): the seeded rows,
 * everything on the seeded Pharmacy and quick lists, and items of the same
 * names on Supermarket's current list, are removed first,
 * with the database's triggers off for that step and for writing the
 * finished trips (a finished trip's items can't otherwise be written). What
 * the testers added to Supermarket by hand stays.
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
): Promise<void> {
  const id = (name: string) => seedShoppingId(houseId, name);
  const moneyId = (name: string) => seedMoneyId(houseId, name);
  const who = (by: "admin" | "adult") => (by === "admin" ? members.adminId : members.adultId);
  const T = monthOf(todayIn("Asia/Jerusalem"));
  const L = addMonths(T, -1);
  const at = (month: "L" | "T", day: number, hour: number) =>
    `${firstDayOf(month === "L" ? L : T).slice(0, 8)}${String(day).padStart(2, "0")}T${String(hour).padStart(2, "0")}:00:00+02:00`;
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
  const currentItems = ON_THE_LIST.map((name) => id(`current-${name}`));

  // 1. Remove what an earlier run left (triggers off for this step).
  await tx`set local session_replication_role = replica`;
  const ownLists = [pharmacyList, quickList];
  await tx`
    delete from shopping.trip_items where house_id = ${houseId} and (
      id = any(${currentItems}::uuid[])
      or trip_id = any(${seededTrips}::uuid[])
      or trip_id in (select id from shopping.trips where list_id = any(${ownLists}::uuid[])))`;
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
    delete from shopping.trips where house_id = ${houseId}
      and (id = any(${seededTrips}::uuid[]) or list_id = any(${ownLists}::uuid[]))`;
  await tx`
    delete from shopping.regular_items where house_id = ${houseId}
      and (id = any(${supermarketRegulars}::uuid[]) or list_id = any(${ownLists}::uuid[]))`;
  await tx`delete from shopping.lists where id = any(${ownLists}::uuid[])`;

  // 2. The stores, and the finished trips with their items, linked to the
  // money seed's expenses (still with triggers off: a finished trip's items
  // can't otherwise be written).
  for (const store of ["Shufersal", "Rami Levy", "Super-Pharm"]) {
    await tx`
      insert into finance.stores (id, house_id, name) values (${id(`store-${store}`)}, ${houseId}, ${store})
      on conflict (id) do update set name = excluded.name, hidden = false, deleted_at = null`;
  }
  const supermarket = await category("supermarket");
  for (const trip of FINISHED) {
    const tripId = id(trip.key);
    const expenseId = moneyId(`expense-${trip.expense}`);
    const storeId = id(`store-${trip.store}`);
    await tx`
      insert into shopping.trips
        (id, house_id, list_id, started_at, finished_at, finished_by, store_id, category_id,
         must_amount, not_must_amount, must_expense_id, created_by)
      values (${tripId}, ${houseId}, ${mainList}, ${at(trip.month, Math.max(1, trip.day - 3), 9)},
              ${at(trip.month, trip.day, 18)}, ${who(trip.by)}, ${storeId}, ${supermarket},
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
                ${item.bought ? at(trip.month, trip.day, 18) : null},
                ${item.bought ? who(trip.by) : null}, ${who(trip.by)})`;
    }
  }
  // The finished quick list: last month's "Pharmacy" expense (Health).
  const health = await category("health");
  await tx`
    insert into shopping.lists (id, house_id, kind, name, archived_at, created_by)
    values (${quickList}, ${houseId}, 'quick', 'Before the trip', ${at("L", 20, 12)}, ${members.adultId})`;
  await tx`
    insert into shopping.trips
      (id, house_id, list_id, started_at, finished_at, finished_by, store_id, category_id,
       must_amount, not_must_amount, must_expense_id, created_by)
    values (${quickTrip}, ${houseId}, ${quickList}, ${at("L", 19, 20)}, ${at("L", 20, 12)},
            ${members.adultId}, ${id("store-Super-Pharm")}, ${health}, 12000, 0,
            ${moneyId("expense-l-pharmacy")}, ${members.adultId})`;
  await tx`
    update finance.expenses set source = 'shopping', source_id = ${quickTrip},
      store_id = ${id("store-Super-Pharm")}
    where id = ${moneyId("expense-l-pharmacy")}`;
  for (const name of ["Sunscreen", "Insect repellent"]) {
    await tx`
      insert into shopping.trip_items
        (id, house_id, trip_id, name, group_key, checked_at, checked_by, created_by)
      values (${id(`trip-quick-${name}`)}, ${houseId}, ${quickTrip}, ${name}, 'personal_care',
              ${at("L", 20, 12)}, ${members.adultId}, ${members.adultId})`;
  }

  // 3. The rest with the database's rules on.
  await tx`set local session_replication_role = origin`;
  for (const [index, item] of SUPERMARKET_REGULARS.entries()) {
    await tx`
      insert into shopping.regular_items
        (id, house_id, list_id, name, group_key, default_quantity, is_not_must, sort_order)
      values (${id(`regular-${item.name}`)}, ${houseId}, ${mainList}, ${item.name}, ${item.group},
              ${item.quantity ?? null}, ${item.notMust ?? false}, ${index + 1})
      on conflict do nothing`;
  }
  const [current] = await tx<{ id: string }[]>`
    select id from shopping.trips
    where list_id = ${mainList} and finished_at is null and deleted_at is null`;
  for (const name of ON_THE_LIST) {
    const item = SUPERMARKET_REGULARS.find((regular) => regular.name === name)!;
    const inCart = IN_THE_CART.includes(name);
    await tx`
      insert into shopping.trip_items
        (id, house_id, trip_id, name, group_key, quantity, is_not_must, regular_item_id,
         checked_at, checked_by)
      values (${id(`current-${name}`)}, ${houseId}, ${current!.id}, ${item.name}, ${item.group},
              ${item.quantity ?? null}, ${item.notMust ?? false}, ${id(`regular-${name}`)},
              ${inCart ? new Date() : null}, ${inCart ? members.adultId : null})
      on conflict do nothing`;
  }

  // The Pharmacy list (Health), after Supermarket, with its current list.
  // (Skipped if the testers made a list of that name themselves.)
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
