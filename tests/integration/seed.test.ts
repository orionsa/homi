import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";

import { createDb } from "@/lib/db/client";
import { withUserTransaction, type SignedInUser } from "@/lib/db/transaction";
import { addMonths, monthOf, todayIn } from "@/lib/months";
import { getDocument, listDocuments } from "@/modules/documents";
import { getBudgetProgress, getDashboard } from "@/modules/finance";
import { listTasks, listWaitingForMe } from "@/modules/tasks";

import { latestFebruary, seedBudgetsId } from "../../scripts/seed-budgets.ts";
import { seedDocumentsId } from "../../scripts/seed-documents.ts";
import { SEEDED_TYPES, seedNotificationsId } from "../../scripts/seed-notifications.ts";
import { seedShoppingId } from "../../scripts/seed-shopping.ts";
import { seedTasksId } from "../../scripts/seed-tasks.ts";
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

  it("007 the seed gives Test House A tasks, appointments, events and a repeating task, and Test House B none", async () => {
    const [houseA, houseB] = SEED_HOUSES.map((house) => house.id);
    const id = (key: string) => seedTasksId(houseA!, key);
    const statuses = await sql<{ status: string; type: string; n: number }[]>`
      select status, type, count(*)::int as n from tasks.tasks
      where house_id = ${houseA!} and deleted_at is null and series_id is null
        and id = any(${[
          "todo-gate",
          "todo-bulbs",
          "todo-car",
          "todo-water",
          "todo-tap",
          "todo-books",
          "todo-sofa",
          "appt-dentist",
          "appt-teacher",
          "appt-garage",
          "appt-vet",
        ].map(id)}::uuid[])
      group by status, type order by type, status`;
    expect(statuses).toEqual([
      { status: "accepted", type: "appointment", n: 2 },
      { status: "open", type: "appointment", n: 1 },
      { status: "waiting", type: "appointment", n: 1 },
      { status: "accepted", type: "todo", n: 1 },
      { status: "cancelled", type: "todo", n: 1 },
      { status: "done", type: "todo", n: 2 },
      { status: "open", type: "todo", n: 2 },
      { status: "waiting", type: "todo", n: 1 },
    ]);
    // The appointments are within the next two weeks.
    const [late] = await sql<{ n: number }[]>`
      select count(*)::int as n from tasks.tasks
      where id = any(${["appt-dentist", "appt-teacher", "appt-garage", "appt-vet"].map(id)}::uuid[])
        and (starts_at < now() or starts_at > now() + interval '15 days')`;
    expect(late!.n).toBe(0);
    // A time slot, an all-day event and three days with both adults and a guest.
    const events = await sql<{ kind: string; members: number; guests: number }[]>`
      select e.kind,
        (select count(*)::int from tasks.event_participants p
         where p.event_id = e.id and p.member_id is not null and p.deleted_at is null) as members,
        (select count(*)::int from tasks.event_participants p
         where p.event_id = e.id and p.guest_name is not null and p.deleted_at is null) as guests
      from tasks.events e
      where e.id = any(${["event-committee", "event-trip", "event-visit"].map(id)}::uuid[])
        and e.deleted_at is null
      order by e.kind`;
    expect(events).toEqual([
      { kind: "all_day", members: 0, guests: 0 },
      { kind: "days", members: 2, guests: 1 },
      { kind: "slot", members: 0, guests: 0 },
    ]);
    // The trash: weekly in turns between the two adults, with its next dates made.
    const turns = await sql<{ assignee_id: string; status: string }[]>`
      select assignee_id, status from tasks.tasks
      where series_id = ${id("series-trash")} and deleted_at is null
        and occurs_on >= (now() at time zone 'Asia/Jerusalem')::date
      order by occurs_on limit 4`;
    const admin = SEED_MEMBERS.find((member) => member.displayName === "Admin A")!.id;
    const adult = SEED_MEMBERS.find((member) => member.displayName === "Adult A")!.id;
    expect(new Set(turns.map((turn) => turn.assignee_id))).toEqual(new Set([admin, adult]));
    for (const turn of turns) {
      expect(turn.status).toBe(turn.assignee_id === admin ? "accepted" : "waiting");
    }
    // The done tap is the money seed's plumber.
    const [expense] = await sql<{ n: number }[]>`
      select count(*)::int as n from finance.expenses
      where source = 'task' and source_id = ${id("todo-tap")} and deleted_at is null`;
    expect(expense!.n).toBe(1);
    const [inB] = await sql<{ n: number }[]>`
      select (select count(*) from tasks.tasks where house_id = ${houseB!})::int
           + (select count(*) from tasks.events where house_id = ${houseB!})::int as n`;
    expect(inB!.n).toBe(0);
  });

  it("008 the seed gives House A's adults a notification of each type and quiet hours, and House B none", async () => {
    const [houseA, houseB] = SEED_HOUSES.map((house) => house.id);
    const adults = SEED_MEMBERS.filter(
      (member) => member.house === "Test House A" && member.role !== "kid",
    );
    for (const adult of adults) {
      const key = adult.role === "admin" ? "admin" : "adult";
      const ids = SEEDED_TYPES.map((type) => seedNotificationsId(houseA!, `${key}-${type}`));
      const rows = await sql<{ type: string; read: boolean; sent: boolean }[]>`
        select type, read_at is not null as read, sent_at is not null as sent
        from notifications.queue
        where id = any(${ids}::uuid[]) and member_id = ${adult.id} and deleted_at is null`;
      // Every type once, read and unread, and none waiting to be pushed.
      expect(rows.map((row) => row.type).sort()).toEqual([...SEEDED_TYPES].sort());
      expect(new Set(rows.map((row) => row.read))).toEqual(new Set([true, false]));
      expect(rows.every((row) => row.sent)).toBe(true);
    }
    const quiet = await sql<{ member_id: string; start_time: string; end_time: string }[]>`
      select member_id, start_time::text, end_time::text from notifications.quiet_hours
      where id = ${seedNotificationsId(houseA!, "adult-quiet")} and deleted_at is null`;
    expect(quiet).toEqual([
      {
        member_id: SEED_MEMBERS.find((m) => m.displayName === "Adult A")!.id,
        start_time: "22:00:00",
        end_time: "07:00:00",
      },
    ]);
    // Reminders over the coming week come from the seeded tasks and events.
    const [reminders] = await sql<{ n: number }[]>`
      select (select count(*) from tasks.tasks where house_id = ${houseA!} and deleted_at is null
                and remind_at between now() and now() + interval '7 days')::int
           + (select count(*) from tasks.events where house_id = ${houseA!} and deleted_at is null
                and remind_at between now() and now() + interval '7 days')::int as n`;
    expect(reminders!.n).toBeGreaterThan(0);
    const [inB] = await sql<{ n: number }[]>`
      select (select count(*) from notifications.queue where house_id = ${houseB!})::int
           + (select count(*) from notifications.quiet_hours where house_id = ${houseB!})::int as n`;
    expect(inB!.n).toBe(0);
  });

  it("007 SC-003 every seeded task is in exactly one list, the one its status gives", async () => {
    const [houseA] = SEED_HOUSES.map((house) => house.id);
    const db = createDb({ connectionString: inject("databaseUrl") });
    try {
      const people = await sql<{ member_id: string; user_id: string; email: string }[]>`
        select m.id as member_id, m.user_id, u.email from identity.members m
        join auth.users u on u.id = m.user_id
        where m.house_id = ${houseA!} and m.removed_at is null and m.role <> 'kid'`;
      const userOf = (memberId: string): SignedInUser => {
        const person = people.find((each) => each.member_id === memberId)!;
        return { id: person.user_id, email: person.email };
      };
      const tasks = await sql<{ id: string; status: string; assignee_id: string | null }[]>`
        select id, status, assignee_id from tasks.tasks
        where house_id = ${houseA!} and deleted_at is null
          and (series_id is null or occurs_on <= (now() at time zone 'Asia/Jerusalem')::date + 60)`;
      expect(tasks.length).toBeGreaterThan(10);
      // Each list, as the people who see it: the pool and "Done" are everyone's.
      const anyone = userOf(people[0]!.member_id);
      const as = <R>(user: SignedInUser, step: Parameters<typeof withUserTransaction<R>>[1]) =>
        withUserTransaction(user, step, db);
      const idsOf = (rows: { id: string }[]) => new Set(rows.map((row) => row.id));
      const open = idsOf(await as(anyone, (tx) => listTasks(tx, "open")));
      const done = idsOf(await as(anyone, (tx) => listTasks(tx, "done")));
      const waiting = new Map<string, Set<string>>();
      const mine = new Map<string, Set<string>>();
      for (const person of people) {
        const user = userOf(person.member_id);
        waiting.set(person.member_id, idsOf(await as(user, (tx) => listWaitingForMe(tx))));
        mine.set(person.member_id, idsOf(await as(user, (tx) => listTasks(tx, "mine"))));
      }
      for (const task of tasks) {
        const lists = [
          open.has(task.id) ? "open" : null,
          task.assignee_id && waiting.get(task.assignee_id)?.has(task.id) ? "waiting" : null,
          task.assignee_id && mine.get(task.assignee_id)?.has(task.id) ? "mine" : null,
          done.has(task.id) ? "done" : null,
        ].filter(Boolean);
        const expected = {
          open: "open",
          waiting: "waiting",
          accepted: "mine",
          done: "done",
          cancelled: "done",
        }[task.status];
        expect(lists, `${task.id} (${task.status})`).toEqual([expected]);
      }
    } finally {
      await db.destroy();
    }
  });
  it("009 the seed gives Test House A budgets, bills due soon and a year of history, once, and Test House B none", async () => {
    const [houseA, houseB] = SEED_HOUSES.map((house) => house.id);
    const id = (key: string) => seedBudgetsId(houseA!, key);
    const counts = await sql<{ house_id: string; budgets: number; tags: number; alerts: number }[]>`
      select h.id as house_id,
        (select count(*)::int from finance.budgets b where b.house_id = h.id and b.deleted_at is null) as budgets,
        (select count(*)::int from finance.tags t where t.house_id = h.id and t.deleted_at is null) as tags,
        (select count(*)::int from finance.budget_alerts_sent a where a.house_id = h.id) as alerts
      from identity.houses h where h.id = any(${[houseA!, houseB!]}::uuid[])`;
    const b = counts.find((row) => row.house_id === houseB)!;
    expect(b).toMatchObject({ budgets: 0, tags: 0, alerts: 0 });

    // Run twice (beforeAll): each seeded row once.
    const [once] = await sql<
      { budgets: number; bills: number; history: number; entries: number }[]
    >`
      select
        (select count(*)::int from finance.budgets where house_id = ${houseA!} and deleted_at is null
           and starts_on >= date_trunc('month', now() at time zone 'Asia/Jerusalem')::date - interval '13 months') as budgets,
        (select count(*)::int from finance.recurring_expenses where house_id = ${houseA!}
           and name in ('Car insurance', 'Water') and deleted_at is null) as bills,
        (select count(*)::int from finance.expenses where house_id = ${houseA!}
           and description in ('Weekly shop', 'Groceries') and store_id is not null and source = 'manual'
           and deleted_at is null) as history,
        (select count(*)::int from finance.income_entries where house_id = ${houseA!}
           and source = 'one_off' and description = 'Salary' and deleted_at is null) as entries`;
    expect(once).toEqual({ budgets: 5, bills: 2, history: 24, entries: 24 });

    const tags = await sql<{ name: string; archived: boolean }[]>`
      select name, archived_at is not null as archived from finance.tags
      where house_id = ${houseA!} and deleted_at is null order by name`;
    expect(tags).toEqual([
      { name: "Birthday 2025", archived: true },
      { name: "Greece 2026", archived: false },
      { name: "Home office", archived: false },
    ]);

    // The February coat, ₪200.00 of it refunded in April.
    const T = monthOf(todayIn("Asia/Jerusalem"));
    const [coat] = await sql<{ month: string; refunded: number; received_on: string }[]>`
      select to_char(m.month, 'YYYY-MM') as month, m.refunded::int as refunded, to_char(r.received_on, 'YYYY-MM') as received_on
      from finance.expense_months m join finance.refunds r on r.expense_id = m.expense_id
      where m.id = ${id("month-coat")}`;
    expect(coat).toEqual({
      month: latestFebruary(T),
      refunded: 20000,
      received_on: addMonths(latestFebruary(T), 2),
    });

    // As Admin A: Supermarket in the warning tone, Food out over, the
    // trend's first month with data inside its window, and both bills upcoming.
    const db = createDb({ connectionString: inject("databaseUrl") });
    try {
      const [admin] = await sql<{ user_id: string; email: string }[]>`
        select u.id as user_id, u.email from auth.users u where u.email = 'admin.a@example.com'`;
      const user: SignedInUser = { id: admin!.user_id, email: admin!.email };
      const keys = await sql<{ id: string; default_key: string; hidden: boolean }[]>`
        select id, default_key, hidden from finance.categories where house_id = ${houseA!}`;
      const keyOf = (categoryId: string) => keys.find((row) => row.id === categoryId)!.default_key;
      const progress = await withUserTransaction(user, (tx) => getBudgetProgress(tx, T), db);
      const tones = Object.fromEntries(progress.rows.map((row) => [keyOf(row.categoryId), row]));
      // ₪512.40 of ₪600.00 and ₪1,144.50 of ₪1,000.00.
      expect(tones.supermarket).toMatchObject({ tone: "warning", spent: 51240, budget: 60000 });
      expect(tones.food_out).toMatchObject({ tone: "over", spent: 114450, budget: 100000 });
      expect(tones.bills).toMatchObject({ budget: 100000 });
      expect(tones.subscriptions).toMatchObject({ hidden: true, budget: 12000 });

      const dashboard = await withUserTransaction(user, (tx) => getDashboard(tx, T), db);
      expect(dashboard.trend.filter((month) => month.totals !== null)).toHaveLength(12);
      // With the money seed's electricity, also every 2 months: both are due
      // next month and again in three months, the insurance in two.
      expect(dashboard.upcoming.map((bill) => [bill.name, bill.dueMonth])).toEqual([
        ["Electricity", addMonths(T, 1)],
        ["Water", addMonths(T, 1)],
        ["Car insurance", addMonths(T, 2)],
        ["Electricity", addMonths(T, 3)],
        ["Water", addMonths(T, 3)],
      ]);
    } finally {
      await db.destroy();
    }
  });

  it("010 the seed gives Test House A documents in every state, once, with their files, and Test House B one", async () => {
    const [houseA, houseB] = SEED_HOUSES.map((house) => house.id);
    // Run twice (beforeAll): each seeded document, task and snooze once.
    const [counts] = await sql<{ a: number; b: number; snoozes: number }[]>`
      select
        (select count(*)::int from documents.documents where house_id = ${houseA!}
           and id = any(${[
             "passport",
             "home-insurance",
             "car-insurance",
             "car-test",
             "fridge-warranty",
             "driving-licence",
             "kid-passport",
           ].map((key) => seedDocumentsId(houseA!, key))}::uuid[])) as a,
        (select count(*)::int from documents.documents where house_id = ${houseB!}
           and deleted_at is null) as b,
        (select count(*)::int from documents.renewal_snoozes where house_id = ${houseA!}
           and id = ${seedDocumentsId(houseA!, "home-insurance-snooze")}) as snoozes`;
    expect(counts).toMatchObject({ a: 7, b: 1, snoozes: 1 });

    // As Admin A: every state, in the list's groups, with whose each is.
    const db = createDb({ connectionString: inject("databaseUrl") });
    try {
      const [admin] = await sql<{ user_id: string; email: string }[]>`
        select u.id as user_id, u.email from auth.users u where u.email = 'admin.a@example.com'`;
      const user: SignedInUser = { id: admin!.user_id, email: admin!.email };
      const list = await withUserTransaction(user, (tx) => listDocuments(tx), db);
      const seeded = Object.fromEntries(list.map((document) => [document.name, document]));
      expect(seeded["Passport"]).toMatchObject({ group: "renew_soon", state: "open" });
      expect(seeded["Passport"]!.assignee?.name).toBe("Adult A");
      expect(seeded["Home insurance"]).toMatchObject({
        group: "renew_soon",
        state: "open",
        assignee: null,
      });
      expect(seeded["Car insurance"]).toMatchObject({
        group: "later",
        state: "later",
        hasFile: true,
      });
      expect(seeded["Car test"]).toMatchObject({ group: "expired", state: "open" });
      expect(seeded["Fridge warranty"]).toMatchObject({
        group: "renew_soon",
        state: "waiting_for_date",
        hasFile: true,
      });
      expect(seeded["Driving licence"]).toMatchObject({ state: "cancelled" });
      expect(seeded["Kid A's passport"]).toMatchObject({ group: "later", state: "later" });
      expect(seeded["Kid A's passport"]!.owner).toMatchObject({ kind: "member", name: "Kid A" });

      // The car insurance is linked to the seeded yearly bill, and its PDF is stored.
      const car = await withUserTransaction(
        user,
        (tx) => getDocument(tx, seedDocumentsId(houseA!, "car-insurance")),
        db,
      );
      expect(car.bill).toMatchObject({
        id: seedBudgetsId(houseA!, "bill-car-insurance"),
        live: true,
      });
      const stored = await sql<{ name: string }[]>`
        select name from storage.objects where bucket_id = 'documents'
          and name = any(${[car.file!.path]})`;
      expect(stored).toHaveLength(1);
    } finally {
      await db.destroy();
    }
  });
});
