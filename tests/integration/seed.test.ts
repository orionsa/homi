import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";

import { seedShoppingId } from "../../scripts/seed-shopping.ts";
import { generateSecret } from "../../scripts/setup-local.ts";
import {
  SEED_HOUSES,
  SEED_LOGINS_WITHOUT_HOUSE,
  SEED_MEMBERS,
  seed,
  type SeedSettings,
} from "../../scripts/seed.ts";

// Spec 001, T016 (AC-2.6): the seed creates exactly the documented houses,
// members and logins, and the logins work. Runs against local Supabase.
//
// Uses the password already in .env.local when there is one, so running the
// tests doesn't change the password you sign in with locally.

const supabaseUrl = inject("supabaseUrl");
const sql = postgres(inject("databaseUrl"), { max: 1, onnotice: () => {} });

function testPassword(): string {
  if (existsSync(".env.local")) {
    const fromFile = parseEnv(readFileSync(".env.local", "utf8")).TEST_USER_PASSWORD;
    if (fromFile) return fromFile;
  }
  return generateSecret();
}

const settings: SeedSettings = {
  homiEnv: "local",
  supabaseUrl,
  serviceRoleKey: inject("serviceRoleKey"),
  databaseUrl: inject("databaseUrl"),
  testUserPassword: testPassword(),
};

async function signIn(email: string, password: string): Promise<number> {
  const response = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: inject("anonKey"), "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  return response.status;
}

describe("seed", () => {
  beforeAll(async () => {
    if (!supabaseUrl) {
      throw new Error("These tests need Supabase's sign-in service: run npm run db:start.");
    }
    await seed(settings);
    // Twice: re-running must be safe and change nothing.
    await seed(settings);
  });
  afterAll(() => sql.end());

  it("AC-2.6 local setup seeds the documented users", async () => {
    const members = await sql`
      select h.name as house, m.display_name, m.role, u.email
      from identity.members m
      join identity.houses h on h.id = m.house_id
      left join auth.users u on u.id = m.user_id
      where m.id::text like '5eed0000-%' and m.deleted_at is null
      order by h.name, m.display_name`;
    expect(members.map((m) => [m.house, m.display_name, m.role, m.email])).toEqual([
      ["Test House A", "Admin A", "admin", "admin.a@example.com"],
      ["Test House A", "Adult A", "adult", "adult.a@example.com"],
      ["Test House A", "Kid A", "kid", null],
      ["Test House B", "Admin B", "admin", "admin.b@example.com"],
    ]);
    const [noHouse] = await sql`
      select count(m.id)::int as memberships from auth.users u
      left join identity.members m
        on m.user_id = u.id and m.removed_at is null and m.deleted_at is null
      where u.email = 'nohouse@example.com'`;
    expect(noHouse?.memberships).toBe(0);
  });

  it("002 AC-1.10 the seed allows only the first login without a house to create a house", async () => {
    const creators = await sql`
      select email from platform.house_creators where email like '%@example.com' order by email`;
    expect(creators.map((row) => row.email)).toContain("nohouse@example.com");
    expect(creators.map((row) => row.email)).not.toContain("notallowed@example.com");
  });

  it("AC-2.6 every seeded login signs in with the test password", async () => {
    for (const email of [
      "admin.a@example.com",
      "adult.a@example.com",
      "admin.b@example.com",
      "nohouse@example.com",
      "notallowed@example.com",
    ]) {
      expect(await signIn(email, settings.testUserPassword), email).toBe(200);
    }
    expect(await signIn("admin.a@example.com", "not-the-password")).toBe(400);
  });

  it("re-running doesn't duplicate anything", async () => {
    const [counts] = await sql`
      select
        (select count(*)::int from identity.houses where name like 'Test House _') as houses,
        (select count(*)::int from auth.users where email like '%@example.com'
           and email in ('admin.a@example.com','adult.a@example.com','admin.b@example.com',
                         'nohouse@example.com','notallowed@example.com')) as logins,
        (select count(*)::int from platform.house_creators where email = 'nohouse@example.com') as creators`;
    expect(counts).toEqual({ houses: 2, logins: 5, creators: 1 });
  });

  it("005 AC-3.7 both test houses get a Supermarket list with its category and a current list, once", async () => {
    for (const house of SEED_HOUSES) {
      const rows = await sql<{ default_key: string | null; current: number }[]>`
        select c.default_key,
          (select count(*)::int from shopping.trips t
           where t.list_id = l.id and t.finished_at is null and t.deleted_at is null) as current
        from shopping.lists l
        left join finance.categories c on c.id = l.category_id
        where l.house_id = ${house.id} and l.is_main`;
      expect(rows, house.name).toEqual([{ default_key: "supermarket", current: 1 }]);
    }
  });

  it("003 AC-7.1 both test houses get the 14 default categories, once, in order", async () => {
    for (const house of SEED_HOUSES) {
      const rows = await sql<{ default_key: string; sort_order: number }[]>`
        select default_key, sort_order from finance.categories
        where house_id = ${house.id} and deleted_at is null
        order by sort_order`;
      expect(rows.map((row) => row.default_key)).toEqual([
        "housing",
        "bills",
        "supermarket",
        "food_out",
        "car",
        "health",
        "kids_education",
        "home_maintenance",
        "clothes",
        "leisure",
        "subscriptions",
        "gifts_events",
        "loans",
        "other",
      ]);
    }
  });

  it("puts the logins back after manual testing moved them around", async () => {
    // The test database after manual testing (2026-12-08): Newcomer made a
    // house, Not allowed joined Test House A, and Adult A left and joined
    // again as a new member. Re-seeding failed on "one active house per login".
    const login = async (email: string) =>
      (await sql`select id from auth.users where email = ${email}`)[0]!.id as string;
    const houseA = SEED_HOUSES[0].id;
    const [made] = await sql`
      insert into identity.houses (name) values ('Made while testing') returning id`;
    await sql`
      insert into identity.members (house_id, user_id, display_name, color, role)
      values (${made!.id}, ${await login("nohouse@example.com")}, 'Newcomer', 1, 'admin'),
             (${houseA}, ${await login("notallowed@example.com")}, 'Not allowed', 2, 'adult')`;
    await sql`
      update identity.members set removed_at = now(), removed_reason = 'left'
      where id = ${SEED_MEMBERS.find((m) => m.email === "adult.a@example.com")!.id}`;
    await sql`
      insert into identity.members (house_id, user_id, display_name, color, role)
      values (${houseA}, ${await login("adult.a@example.com")}, 'Adult A again', 3, 'adult')`;

    await seed(settings);

    const active = await sql`
      select u.email, m.id from identity.members m join auth.users u on u.id = m.user_id
      where u.email = any(${[
        ...SEED_MEMBERS.flatMap((m) => (m.email ? [m.email] : [])),
        ...SEED_LOGINS_WITHOUT_HOUSE,
      ]})
        and m.removed_at is null and m.deleted_at is null
      order by u.email`;
    expect(active.map((row) => [row.email, row.id])).toEqual(
      SEED_MEMBERS.flatMap((m) => (m.email ? [[m.email, m.id]] : [])).sort(([a], [b]) =>
        a!.localeCompare(b!),
      ),
    );
    const [house] = await sql`select deleted_at from identity.houses where id = ${made!.id}`;
    expect(house!.deleted_at).not.toBeNull();
  });

  it("003 the seed gives Test House A a month of example money and Test House B none", async () => {
    const [houseA, houseB] = SEED_HOUSES.map((house) => house.id);
    const counts = await sql<
      { house_id: string; expenses: number; bills: number; incomes: number }[]
    >`
      select h.id as house_id,
        (select count(*)::int from finance.expenses e where e.house_id = h.id and e.deleted_at is null) as expenses,
        (select count(*)::int from finance.recurring_expenses b where b.house_id = h.id and b.deleted_at is null) as bills,
        (select count(*)::int from finance.incomes i where i.house_id = h.id and i.deleted_at is null) as incomes
      from identity.houses h where h.id = any(${[houseA!, houseB!]}::uuid[])`;
    const a = counts.find((row) => row.house_id === houseA)!;
    const b = counts.find((row) => row.house_id === houseB)!;
    // 15 expenses and 2 paid bills, plus whatever was added by hand while testing.
    expect(a.expenses).toBeGreaterThanOrEqual(17);
    expect(a.bills).toBeGreaterThanOrEqual(2);
    expect(a.incomes).toBeGreaterThanOrEqual(3);
    expect(b).toMatchObject({ expenses: 0, bills: 0, incomes: 0 });
  });

  it("005 the seed gives Test House A example lists and trips, and Test House B only Supermarket", async () => {
    const [houseA, houseB] = SEED_HOUSES.map((house) => house.id);
    const lists = await sql<
      {
        house_id: string;
        kind: string;
        is_main: boolean;
        name: string | null;
        finished: boolean;
        regulars: number;
      }[]
    >`
      select l.house_id, l.kind, l.is_main, l.name, l.archived_at is not null as finished,
        (select count(*)::int from shopping.regular_items r
         where r.list_id = l.id and r.deleted_at is null) as regulars
      from shopping.lists l
      where l.house_id = any(${[houseA!, houseB!]}::uuid[]) and l.deleted_at is null
        and (l.is_main or l.name in ('Pharmacy', 'Before the trip'))
      order by l.is_main desc, l.name`;
    const of = (house: string) => lists.filter((list) => list.house_id === house);
    // House B: only its Supermarket list from the seed (anything on it was added by hand).
    expect(of(houseB!)).toEqual([expect.objectContaining({ is_main: true })]);
    expect(of(houseA!)).toEqual([
      expect.objectContaining({ is_main: true }),
      expect.objectContaining({ kind: "quick", name: "Before the trip", finished: true }),
      expect.objectContaining({ kind: "recurring", name: "Pharmacy", regulars: 2 }),
    ]);
    // Supermarket's 15 regular items (plus any added by hand while testing).
    expect(of(houseA!)[0]!.regulars).toBeGreaterThanOrEqual(15);

    // Supermarket's current list: 8 items, 3 in the cart.
    const [current] = await sql<{ items: number; checked: number }[]>`
      select count(*)::int as items, count(i.checked_at)::int as checked
      from shopping.trip_items i
      join shopping.trips t on t.id = i.trip_id
      join shopping.lists l on l.id = t.list_id
      where l.house_id = ${houseA!} and l.is_main and t.finished_at is null
        and i.deleted_at is null and i.id in (
          select id from shopping.trip_items where name in
            ('Milk', 'Eggs', 'Bread', 'Cucumbers', 'Tomatoes', 'Hummus', 'Toilet paper', 'Bamba'))`;
    expect(current).toEqual({ items: 8, checked: 3 });

    // Three finished trips, each the money seed's expense: last month and this month.
    const finished = await sql<
      { amount: number; month_offset: number; source: string; same: boolean }[]
    >`
      select t.must_amount::int as amount,
        (extract(year from age(date_trunc('month', now() at time zone 'Asia/Jerusalem'),
                              date_trunc('month', e.paid_on))) * 12
         + extract(month from age(date_trunc('month', now() at time zone 'Asia/Jerusalem'),
                                  date_trunc('month', e.paid_on))))::int as month_offset,
        e.source, e.amount = t.must_amount and e.source_id = t.id as same
      from shopping.trips t
      join finance.expenses e on e.id = t.must_expense_id
      where t.house_id = ${houseA!} and t.finished_at is not null
        and t.id = any(${["trip-l", "trip-quick", "trip-t"].map((key) => seedShoppingId(houseA!, key))}::uuid[])
      order by e.paid_on`;
    expect(finished).toEqual([
      { amount: 45230, month_offset: 1, source: "shopping", same: true },
      { amount: 12000, month_offset: 1, source: "shopping", same: true },
      { amount: 51240, month_offset: 0, source: "shopping", same: true },
    ]);
    const [inB] = await sql<{ trips: number }[]>`
      select count(*)::int as trips from shopping.trips where house_id = ${houseB!} and finished_at is not null`;
    expect(inB!.trips).toBe(0);
  });
});
