/**
 * Throwaway members for end-to-end tests (spec 001, T022).
 *
 * Signed in, the app uses the member's own language and theme. Tests that
 * change those, or that check a signed-in screen in the browser's language,
 * each get their own member in Test House A, with a random login, so the
 * four projects running at once never change each other's settings. The
 * member is removed afterwards (triggers off for that clean-up connection
 * only, as household rows can't otherwise be deleted).
 */
import { randomBytes, randomUUID } from "node:crypto";

import { test as base, type Page, type Route } from "@playwright/test";
import postgres from "postgres";

import { seedMoney } from "../../scripts/seed-money.ts";
import { SEED_HOUSES } from "../../scripts/seed.ts";

import { gotoPastRefreshes, isHebrew } from "./helpers";

/** Every finance table (spec 003), the ones that refer to others first. Fixed names, never input. */
const FINANCE_TABLES_REFERRING_FIRST = [
  "finance.budget_alerts_sent",
  "finance.budgets",
  "finance.import_matches",
  "finance.import_layouts",
  "finance.income_entries",
  "finance.imports",
  "finance.income_versions",
  "finance.incomes",
  "finance.recurring_periods",
  "finance.recurring_expense_versions",
  "finance.recurring_expenses",
  "finance.refunds",
  "finance.expense_tags",
  "finance.expense_for_whom",
  "finance.expense_months",
  "finance.expenses",
  "finance.tags",
  "finance.stores",
  "finance.categories",
] as const;

/** Every shopping table (spec 005), the ones that refer to others first. Fixed names, never input. */
const SHOPPING_TABLES_REFERRING_FIRST = [
  "shopping.trip_items",
  "shopping.trips",
  "shopping.regular_items",
  "shopping.lists",
] as const;

/** Every tasks table (spec 007), the ones that refer to others first. Fixed names, never input. */
const TASKS_TABLES_REFERRING_FIRST = [
  "tasks.comments",
  "tasks.task_for_whom",
  "tasks.tasks",
  "tasks.series_acceptances",
  "tasks.series_rotation",
  "tasks.series",
  "tasks.event_participants",
  "tasks.events",
] as const;

/** Every notifications table (spec 008), the ones that refer to others first. Fixed names, never input. */
const NOTIFICATIONS_TABLES_REFERRING_FIRST = [
  "notifications.deliveries",
  "notifications.queue",
  "notifications.push_subscriptions",
  "notifications.preferences",
  "notifications.quiet_hours",
] as const;

/** Every documents table (spec 010), the ones that refer to others first. Fixed names, never input. */
const DOCUMENTS_TABLES_REFERRING_FIRST = [
  "documents.renewal_snoozes",
  "documents.documents",
] as const;

/** Every google table (specs 011 and 013), the ones that refer to others first. Fixed names, never input. */
const GOOGLE_TABLES_REFERRING_FIRST = [
  "google.calendar_entries",
  "google.calendar_tokens",
  "google.calendar_connections",
  "google.export_runs",
  "google.spreadsheets",
  "google.drive_tokens",
  "google.drive_connections",
] as const;

export type E2eMember = {
  email: string;
  password: string;
  displayName: string;
  initials: string;
  memberId: string;
  userId: string;
};

function setting(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} isn't set: run npm run setup:local first.`);
  return value;
}

const adminHeaders = () => ({
  apikey: setting("SUPABASE_SERVICE_ROLE_KEY"),
  Authorization: `Bearer ${setting("SUPABASE_SERVICE_ROLE_KEY")}`,
  "Content-Type": "application/json",
});

const houseA = SEED_HOUSES.find((house) => house.name === "Test House A")!.id;

/** A new adult in Test House A. Without a language, the database default (Hebrew) applies. */
export async function createMember(language?: "he" | "en"): Promise<E2eMember> {
  const email = `e2e-${randomUUID()}@example.com`;
  const password = randomBytes(18).toString("base64url");
  const response = await fetch(`${setting("NEXT_PUBLIC_SUPABASE_URL")}/auth/v1/admin/users`, {
    method: "POST",
    headers: adminHeaders(),
    body: JSON.stringify({ email, password, email_confirm: true }),
  });
  if (!response.ok) throw new Error(`Couldn't create a test login (HTTP ${response.status}).`);
  const userId = ((await response.json()) as { id: string }).id;

  const [displayName, initials] = language === "en" ? ["Noa Tester", "NT"] : ["נועה בודקת", "נב"];
  const memberId = randomUUID();
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    await sql`
      insert into identity.members (id, house_id, user_id, display_name, color, role)
      values (${memberId}, ${houseA}, ${userId}, ${displayName}, 7, 'adult')`;
    if (language)
      await sql`update identity.members set language = ${language} where id = ${memberId}`;
  } finally {
    await sql.end();
  }
  return { email, password, displayName, initials, memberId, userId };
}

export async function removeMember(member: E2eMember): Promise<void> {
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    await sql.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from platform.audit_log where row_id = ${member.memberId}`;
      // Spec 008: their devices, notifications and settings, and their own setup steps.
      for (const table of NOTIFICATIONS_TABLES_REFERRING_FIRST) {
        await tx.unsafe(`delete from ${table} where member_id = $1`, [member.memberId]);
      }
      // Spec 011: their Drive connections, tokens, spreadsheets and runs.
      await tx`delete from google.export_runs where member_id = ${member.memberId}`;
      await tx`delete from google.spreadsheets where member_id = ${member.memberId}`;
      await tx`
        delete from google.drive_tokens where connection_id in (
          select id from google.drive_connections where member_id = ${member.memberId})`;
      await tx`delete from google.drive_connections where member_id = ${member.memberId}`;
      // Spec 013: their calendar connections, tokens and entries.
      await tx`delete from google.calendar_entries where member_id = ${member.memberId}`;
      await tx`
        delete from google.calendar_tokens where connection_id in (
          select id from google.calendar_connections where member_id = ${member.memberId})`;
      await tx`delete from google.calendar_connections where member_id = ${member.memberId}`;
      // Spec 010: their snoozes.
      await tx`delete from documents.renewal_snoozes where member_id = ${member.memberId}`;
      await tx`delete from identity.setup_steps where member_id = ${member.memberId}`;
      await tx`delete from identity.members where id = ${member.memberId}`;
    });
  } finally {
    await sql.end();
  }
  await fetch(`${setting("NEXT_PUBLIC_SUPABASE_URL")}/auth/v1/admin/users/${member.userId}`, {
    method: "DELETE",
    headers: adminHeaders(),
  });
}

/** A login without a house (spec 002): on the allowlist of house creators, or not. */
export type E2eNewcomer = { email: string; password: string; userId: string };

export async function createNewcomer(mayCreateHouse: boolean): Promise<E2eNewcomer> {
  const email = `e2e-new-${randomUUID()}@example.com`;
  const password = randomBytes(18).toString("base64url");
  const response = await fetch(`${setting("NEXT_PUBLIC_SUPABASE_URL")}/auth/v1/admin/users`, {
    method: "POST",
    headers: adminHeaders(),
    body: JSON.stringify({ email, password, email_confirm: true }),
  });
  if (!response.ok) throw new Error(`Couldn't create a test login (HTTP ${response.status}).`);
  const userId = ((await response.json()) as { id: string }).id;
  if (mayCreateHouse) {
    const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
    try {
      await sql`insert into platform.house_creators (email) values (${email})`;
    } finally {
      await sql.end();
    }
  }
  return { email, password, userId };
}

/**
 * Removes a newcomer, every house they created or joined with everything in
 * it (rows and stored photos), and their allowlist entry. Household rows can't
 * be deleted otherwise, so triggers are off for this one connection.
 */
export async function removeNewcomer(newcomer: E2eNewcomer): Promise<void> {
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  let houses: string[] = [];
  try {
    houses = (
      await sql<{ house_id: string }[]>`
        select distinct house_id from identity.members where user_id = ${newcomer.userId}`
    ).map((row) => row.house_id);
    const photos = (
      await sql<{ name: string }[]>`
        select name from storage.objects
        where bucket_id = 'photos' and split_part(name, '/', 1) = any(${houses.map(String)})`
    ).map((row) => row.name);
    if (photos.length > 0) {
      await fetch(`${setting("NEXT_PUBLIC_SUPABASE_URL")}/storage/v1/object/photos`, {
        method: "DELETE",
        headers: adminHeaders(),
        body: JSON.stringify({ prefixes: photos }),
      });
    }
    for (const house of houses) await removeDocumentFiles(sql, `${house}/`);
    await sql.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      if (houses.length > 0) {
        await tx`delete from platform.audit_log where house_id = any(${houses})`;
        // Spec 011: a house made in a test may have Google records.
        for (const table of GOOGLE_TABLES_REFERRING_FIRST) {
          await tx.unsafe(`delete from ${table} where house_id = any($1)`, [houses]);
        }
        // Spec 010: a house made in a test may have documents.
        for (const table of DOCUMENTS_TABLES_REFERRING_FIRST) {
          await tx.unsafe(`delete from ${table} where house_id = any($1)`, [houses]);
        }
        // Spec 008: a house made in a test may have notifications.
        for (const table of NOTIFICATIONS_TABLES_REFERRING_FIRST) {
          await tx.unsafe(`delete from ${table} where house_id = any($1)`, [houses]);
        }
        // Spec 007: a house made in a test may have tasks and events.
        for (const table of TASKS_TABLES_REFERRING_FIRST) {
          await tx.unsafe(`delete from ${table} where house_id = any($1)`, [houses]);
        }
        // Spec 005: a house made through the app has shopping rows (its
        // Supermarket list). Every shopping table, the referring ones first.
        for (const table of SHOPPING_TABLES_REFERRING_FIRST) {
          await tx.unsafe(`delete from ${table} where house_id = any($1)`, [houses]);
        }
        // Spec 003: a house made through the app has money rows (its default
        // categories). Every finance table, the referring ones first.
        for (const table of FINANCE_TABLES_REFERRING_FIRST) {
          await tx.unsafe(`delete from ${table} where house_id = any($1)`, [houses]);
        }
        await tx`delete from identity.setup_steps where house_id = any(${houses})`;
        await tx`delete from identity.invites where house_id = any(${houses})`;
        await tx`delete from identity.members where house_id = any(${houses})`;
        await tx`delete from identity.houses where id = any(${houses})`;
      }
      await tx`delete from platform.house_creators where email = ${newcomer.email}`;
    });
  } finally {
    await sql.end();
  }
  await fetch(`${setting("NEXT_PUBLIC_SUPABASE_URL")}/auth/v1/admin/users/${newcomer.userId}`, {
    method: "DELETE",
    headers: adminHeaders(),
  });
}

/** The house and role of a login's active member, or null (spec 002, joining). */
export async function membershipOf(
  userId: string,
): Promise<{ houseName: string; role: string } | null> {
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    const rows = await sql<{ house_name: string; role: string }[]>`
      select h.name as house_name, m.role from identity.members m
      join identity.houses h on h.id = m.house_id
      where m.user_id = ${userId} and m.removed_at is null and m.deleted_at is null`;
    const row = rows[0];
    return row ? { houseName: row.house_name, role: row.role } : null;
  } finally {
    await sql.end();
  }
}

/** A house made straight in the database for the members tests (spec 002, T015). */
export type E2eHouse = {
  houseId: string;
  adminId: string;
  adultId: string;
  adminName: string;
  adultName: string;
};

/**
 * A house with `admin` as its admin and `adult` as an adult, both in
 * `language`. Removed with everything in it by removeNewcomer(admin).
 */
export async function houseOfTwo(
  name: string,
  admin: E2eNewcomer,
  adult: E2eNewcomer,
  language: "he" | "en",
): Promise<E2eHouse> {
  const house: E2eHouse = {
    houseId: randomUUID(),
    adminId: randomUUID(),
    adultId: randomUUID(),
    adminName: language === "en" ? "Dana Admin" : "דנה מנהלת",
    adultName: language === "en" ? "Sam Adult" : "סמי מבוגר",
  };
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    await sql`insert into identity.houses (id, name) values (${house.houseId}, ${name})`;
    await sql`
      insert into identity.members (id, house_id, user_id, display_name, color, role, language)
      values (${house.adminId}, ${house.houseId}, ${admin.userId}, ${house.adminName}, 1, 'admin', ${language}),
             (${house.adultId}, ${house.houseId}, ${adult.userId}, ${house.adultName}, 2, 'adult', ${language})`;
  } finally {
    await sql.end();
  }
  return house;
}

/** Gives a house an emoji and a cover photo's address, straight in the database (spec 012, AC-6.5). */
export async function decorateHouse(houseId: string, emoji: string): Promise<void> {
  const cover = `${houseId}/house/${randomUUID()}.webp`;
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    await sql`
      update identity.houses set emoji = ${emoji}, cover_photo_path = ${cover} where id = ${houseId}`;
  } finally {
    await sql.end();
  }
}

/** Deletes a task, an event or a document as the app does, so the deleted lists have a row. */
export async function softDeleteIn(
  table: "tasks.tasks" | "tasks.events" | "documents.documents",
  id: string,
  deletedBy: string,
): Promise<void> {
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    await sql`
      update ${sql(table)} set deleted_at = now(), deleted_by = ${deletedBy} where id = ${id}`;
  } finally {
    await sql.end();
  }
}

/** Sets a house's look, and its accent colour in today's design, straight in the database (spec 012, T014). */
export async function setLookOf(
  houseId: string,
  look: "ocean" | "night",
  accentPalette: string = "teal",
): Promise<void> {
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    await sql`
      update identity.houses set look = ${look}, accent_palette = ${accentPalette}
      where id = ${houseId}`;
  } finally {
    await sql.end();
  }
}

/** A kid in a house, added straight in the database (spec 002, T016). */
export async function addKidTo(houseId: string, name: string): Promise<string> {
  const id = randomUUID();
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    await sql`
      insert into identity.members (id, house_id, display_name, color, role)
      values (${id}, ${houseId}, ${name}, 5, 'kid')`;
  } finally {
    await sql.end();
  }
  return id;
}

/**
 * A member leaves their house, straight in the database: for tests where a
 * form names someone who is no longer in the house when it's saved, so the
 * server refuses it.
 */
export async function leaveHouse(memberId: string): Promise<void> {
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    await sql`
      update identity.members set removed_at = now(), removed_reason = 'left'
      where id = ${memberId}`;
  } finally {
    await sql.end();
  }
}

/** The default money categories for a house made straight in the database (spec 003). */
export async function addDefaultCategories(houseId: string): Promise<void> {
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    await sql`select finance.add_default_categories(${houseId}::uuid)`;
  } finally {
    await sql.end();
  }
}

/**
 * An expense counted in its date's month, written straight in the database
 * the way the finance module writes it (the expense and its month row in one
 * transaction, so the commit-time check passes). Returns its id.
 */
export async function addExpenseTo(
  houseId: string,
  expense: {
    paidBy: string;
    category: string;
    amount: number;
    paidOn: string;
    description?: string;
    isMust?: boolean;
    /** A store's name, added to the house's stores if it isn't there (spec 009). */
    store?: string;
  },
): Promise<string> {
  const id = randomUUID();
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    await sql.begin(async (tx) => {
      let storeId: string | null = null;
      if (expense.store) {
        await tx`
          insert into finance.stores (house_id, name) values (${houseId}, ${expense.store})
          on conflict do nothing`;
        storeId = (
          await tx<{ id: string }[]>`
            select id from finance.stores where house_id = ${houseId} and name = ${expense.store}`
        )[0]!.id;
      }
      await tx`
        insert into finance.expenses
          (id, house_id, amount, category_id, is_must, paid_on, paid_by, description, store_id)
        select ${id}, ${houseId}, ${expense.amount}, c.id, ${expense.isMust ?? true},
               ${expense.paidOn}, ${expense.paidBy}, ${expense.description ?? null}, ${storeId}
        from finance.categories c
        where c.house_id = ${houseId} and c.default_key = ${expense.category}`;
      await tx`
        insert into finance.expense_months (house_id, expense_id, month, amount)
        values (${houseId}, ${id}, date_trunc('month', ${expense.paidOn}::date)::date, ${expense.amount})`;
    });
  } finally {
    await sql.end();
  }
  return id;
}

/** A tag of a house, on the given expenses, written straight in the database (spec 003). */
export async function addTagTo(
  houseId: string,
  name: string,
  expenseIds: string[] = [],
): Promise<string> {
  const id = randomUUID();
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    await sql`insert into finance.tags (id, house_id, name) values (${id}, ${houseId}, ${name})`;
    for (const expenseId of expenseIds) {
      await sql`
        insert into finance.expense_tags (house_id, expense_id, tag_id)
        values (${houseId}, ${expenseId}, ${id})`;
    }
  } finally {
    await sql.end();
  }
  return id;
}

/** Archives a tag straight in the database (spec 003: archived tags leave the dashboard). */
export async function archiveTagIn(tagId: string): Promise<void> {
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    await sql`update finance.tags set archived_at = now() where id = ${tagId}`;
  } finally {
    await sql.end();
  }
}

/** A recurring bill written straight in the database, with its first version (spec 003). */
export async function addBillTo(
  houseId: string,
  bill: {
    name: string;
    amount: number;
    category: string;
    payerId: string;
    frequency: "monthly" | "bimonthly" | "yearly";
    firstDueOn: string;
    isFixed: boolean;
    spreadSide?: "before" | "from_payment";
  },
): Promise<string> {
  const id = randomUUID();
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    await sql.begin(async (tx) => {
      await tx`
        insert into finance.recurring_expenses
          (id, house_id, name, frequency, counting, spread_side, is_fixed, first_due_on)
        values (${id}, ${houseId}, ${bill.name}, ${bill.frequency},
                ${bill.spreadSide ? "spread" : "paid_month"}, ${bill.spreadSide ?? null},
                ${bill.isFixed}, ${bill.firstDueOn})`;
      await tx`
        insert into finance.recurring_expense_versions
          (house_id, recurring_expense_id, effective_from, amount, category_id, is_must, payer_id)
        select ${houseId}, ${id}, date_trunc('month', ${bill.firstDueOn}::date)::date, ${bill.amount},
               c.id, true, ${bill.payerId}
        from finance.categories c where c.house_id = ${houseId} and c.default_key = ${bill.category}`;
    });
  } finally {
    await sql.end();
  }
  return id;
}

/**
 * A category's budget from a month on (spec 009, research R1), written
 * straight in the database: `amount` in agorot, or null for "no budget from
 * this month on". `month` is "YYYY-MM".
 */
export async function addBudgetTo(
  houseId: string,
  category: string,
  amount: number | null,
  month: string,
): Promise<void> {
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    await sql`
      insert into finance.budgets (house_id, category_id, starts_on, amount)
      select ${houseId}, c.id, ${`${month}-01`}::date, ${amount}
      from finance.categories c
      where c.house_id = ${houseId} and c.default_key = ${category}`;
  } finally {
    await sql.end();
  }
}

/** The seeded month of example money (scripts/seed-money.ts) in a house of its own, with a kid. */
export async function seedMoneyIn(house: E2eHouse): Promise<void> {
  const kidId = await addKidTo(house.houseId, "Kid");
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    await sql.begin((tx) =>
      seedMoney(tx, house.houseId, { adminId: house.adminId, adultId: house.adultId, kidId }),
    );
  } finally {
    await sql.end();
  }
}

/**
 * The household's recurring income from `startsMonth` ("2027-01"), written
 * straight in the database without any month's entry, as when the
 * `finance-income` job hasn't run (spec 003, AC-4.2). `amount` in agorot.
 */
export async function addIncomeWithoutEntries(
  houseId: string,
  { name, amount, startsMonth }: { name: string; amount: number; startsMonth: string },
): Promise<void> {
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    await sql`
      with income as (
        insert into finance.incomes (house_id, name, starts_month)
        values (${houseId}, ${name}, ${`${startsMonth}-01`})
        returning id)
      insert into finance.income_versions (house_id, income_id, effective_month, amount)
      select ${houseId}, id, ${`${startsMonth}-01`}, ${amount} from income`;
  } finally {
    await sql.end();
  }
}

/** One refund, one income entry and one recurring income of a house: ids for their screens (spec 012). */
export async function moneyRecordsOf(
  houseId: string,
): Promise<{ refund: string; entry: string; recurring: string; category: string }> {
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    const [row] = await sql<
      { refund: string; entry: string; recurring: string; category: string }[]
    >`
      select
        (select id from finance.refunds where house_id = ${houseId} limit 1) as refund,
        (select id from finance.income_entries
          where house_id = ${houseId} and source = 'one_off' limit 1) as entry,
        (select id from finance.incomes where house_id = ${houseId} limit 1) as recurring,
        (select id from finance.categories where house_id = ${houseId} limit 1) as category`;
    return row!;
  } finally {
    await sql.end();
  }
}

/** A house's Supermarket list and its current trip (spec 005), and the other lists made with it. */
export type E2eShoppingList = {
  listId: string;
  tripId: string;
  others: { listId: string; tripId: string }[];
};

/**
 * A house's Supermarket list with its current trip, items on it and regular
 * items of the list, written straight in the database (spec 005, T008). Needs
 * the house's money categories first (addDefaultCategories). Removed with the
 * house by removeNewcomer.
 */
export async function addShoppingTo(
  houseId: string,
  {
    items = [],
    regulars = [],
    otherLists = [],
    goingBy,
  }: {
    items?: {
      name: string;
      group: string;
      quantity?: string;
      note?: string;
      addedBy?: string;
      notMust?: boolean;
      /** A member id: the item is in the cart, checked by them. */
      checkedBy?: string;
    }[];
    regulars?: { name: string; group: string; quantity?: string }[];
    /** Other recurring lists, each with an empty trip, made before Supermarket and ordered before it. */
    otherLists?: string[];
    /** A member id: they tapped "I'm going shopping" on Supermarket (only they can finish, AC-2.4). */
    goingBy?: string;
  } = {},
): Promise<E2eShoppingList> {
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    return await sql.begin(async (tx) => {
      const others: { listId: string; tripId: string }[] = [];
      for (const [index, name] of otherLists.entries()) {
        // In the order given, each in a place of its own.
        const [other] = await tx<{ id: string }[]>`
          insert into shopping.lists (house_id, kind, name, sort_order, created_at)
          values (${houseId}, 'recurring', ${name}, ${index - otherLists.length},
                  now() - interval '1 day') returning id`;
        const [trip] = await tx<{ id: string }[]>`
          insert into shopping.trips (house_id, list_id) values (${houseId}, ${other!.id}) returning id`;
        others.push({ listId: other!.id, tripId: trip!.id });
      }
      await tx`
        select shopping.add_main_list(${houseId}::uuid, (
          select id from finance.categories
          where house_id = ${houseId} and default_key = 'supermarket' and deleted_at is null))`;
      const [row] = await tx<{ list_id: string; trip_id: string }[]>`
        select l.id as list_id, t.id as trip_id from shopping.lists l
        join shopping.trips t on t.list_id = l.id and t.finished_at is null and t.deleted_at is null
        where l.house_id = ${houseId} and l.is_main`;
      const list = { listId: row!.list_id, tripId: row!.trip_id, others };
      for (const [index, regular] of regulars.entries()) {
        await tx`
          insert into shopping.regular_items
            (house_id, list_id, name, group_key, default_quantity, sort_order)
          values (${houseId}, ${list.listId}, ${regular.name}, ${regular.group},
                  ${regular.quantity ?? null}, ${index})`;
      }
      for (const item of items) {
        await tx`
          insert into shopping.trip_items
            (house_id, trip_id, name, group_key, quantity, note, created_by, is_not_must,
             checked_at, checked_by)
          values (${houseId}, ${list.tripId}, ${item.name}, ${item.group},
                  ${item.quantity ?? null}, ${item.note ?? null}, ${item.addedBy ?? null},
                  ${item.notMust ?? false}, ${item.checkedBy ? new Date() : null},
                  ${item.checkedBy ?? null})`;
      }
      if (goingBy) {
        await tx`
          update shopping.trips set going_by = ${goingBy}, going_since = now()
          where id = ${list.tripId}`;
      }
      return list;
    });
  } finally {
    await sql.end();
  }
}

/** The names on a trip that aren't removed, for checking what was saved (spec 005). */
export async function tripItemsOf(
  tripId: string,
): Promise<{ name: string; group: string; quantity: string | null; note: string | null }[]> {
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    return await sql<
      { name: string; group: string; quantity: string | null; note: string | null }[]
    >`
      select name, group_key as group, quantity, note from shopping.trip_items
      where trip_id = ${tripId} and deleted_at is null order by created_at, id`;
  } finally {
    await sql.end();
  }
}

/** The checked items of a trip that aren't removed, with who checked them (spec 005, AC-2.2). */
export async function checkedItemsOf(
  tripId: string,
): Promise<{ name: string; checkedBy: string }[]> {
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    return await sql<{ name: string; checkedBy: string }[]>`
      select name, checked_by as "checkedBy" from shopping.trip_items
      where trip_id = ${tripId} and deleted_at is null and checked_at is not null
      order by name`;
  } finally {
    await sql.end();
  }
}

/** A list's current trip, and whether the trip given is finished (spec 005, T013). */
export async function currentTripOf(listId: string): Promise<string> {
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    const [row] = await sql<{ id: string }[]>`
      select id from shopping.trips
      where list_id = ${listId} and finished_at is null and deleted_at is null`;
    return row!.id;
  } finally {
    await sql.end();
  }
}

/** A trip's expenses in money, must first (spec 005, AC-2.5). */
export async function tripExpensesOf(tripId: string): Promise<
  {
    id: string;
    amount: number;
    isMust: boolean;
    storeName: string | null;
    categoryKey: string | null;
    description: string | null;
  }[]
> {
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    const rows = await sql<
      {
        id: string;
        amount: string;
        is_must: boolean;
        store_name: string | null;
        category_key: string | null;
        description: string | null;
      }[]
    >`
      select e.id, e.amount, e.is_must, s.name as store_name, c.default_key as category_key,
        e.description
      from finance.expenses e left join finance.stores s on s.id = e.store_id
      left join finance.categories c on c.id = e.category_id
      where e.source = 'shopping' and e.source_id = ${tripId} and e.deleted_at is null
      order by e.is_must desc`;
    return rows.map((row) => ({
      id: row.id,
      amount: Number(row.amount),
      isMust: row.is_must,
      storeName: row.store_name,
      categoryKey: row.category_key,
      description: row.description,
    }));
  } finally {
    await sql.end();
  }
}

/**
 * A quick list with its one trip and the items given (spec 005, T016),
 * added straight in the database. Items with `checkedBy` are in the cart.
 */
export async function addQuickListTo(
  houseId: string,
  {
    name = null,
    items = [],
    goingBy,
  }: {
    name?: string | null;
    items?: { name: string; group: string; checkedBy?: string }[];
    /** A member id: they tapped "I'm going shopping" (only they can finish, AC-2.4). */
    goingBy?: string;
  } = {},
): Promise<{ listId: string; tripId: string }> {
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    return await sql.begin(async (tx) => {
      const [list] = await tx<{ id: string }[]>`
        insert into shopping.lists (house_id, kind, name)
        values (${houseId}, 'quick', ${name}) returning id`;
      const [trip] = await tx<{ id: string }[]>`
        insert into shopping.trips (house_id, list_id, going_by, going_since)
        values (${houseId}, ${list!.id}, ${goingBy ?? null}, ${goingBy ? new Date() : null})
        returning id`;
      for (const item of items) {
        await tx`
          insert into shopping.trip_items
            (house_id, trip_id, name, group_key, checked_at, checked_by)
          values (${houseId}, ${trip!.id}, ${item.name}, ${item.group},
                  ${item.checkedBy ? new Date() : null}, ${item.checkedBy ?? null})`;
      }
      return { listId: list!.id, tripId: trip!.id };
    });
  } finally {
    await sql.end();
  }
}

/**
 * Finishes a list's current trip straight in the database, the way
 * `finishTrip` does (spec 005, T017): the items given on it (those marked
 * bought are checked), a store, the expenses in money with their month rows
 * (none for 0), the trip finished at `finishedAt` by `finishedBy`, and the
 * list's next trip (a quick list is archived instead). Returns the trip's id
 * and its expenses' ids.
 */
export async function addFinishedTrip(
  houseId: string,
  listId: string,
  trip: {
    finishedBy: string;
    storeName: string;
    /** In agorot. */
    must: number;
    notMust: number;
    finishedAt: Date;
    items: { name: string; group: string; bought: boolean }[];
  },
): Promise<{ tripId: string; mustExpenseId: string | null; notMustExpenseId: string | null }> {
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    return await sql.begin(async (tx) => {
      const [current] = await tx<{ id: string; kind: string; category_id: string | null }[]>`
        select t.id, l.kind, coalesce(l.category_id, (
          select id from finance.categories
          where house_id = ${houseId} and default_key = 'supermarket')) as category_id
        from shopping.trips t join shopping.lists l on l.id = t.list_id
        where t.list_id = ${listId} and t.finished_at is null and t.deleted_at is null`;
      const tripId = current!.id;
      for (const item of trip.items) {
        await tx`
          insert into shopping.trip_items
            (house_id, trip_id, name, group_key, checked_at, checked_by)
          values (${houseId}, ${tripId}, ${item.name}, ${item.group},
                  ${item.bought ? trip.finishedAt : null}, ${item.bought ? trip.finishedBy : null})`;
      }
      const [store] = await tx<{ id: string }[]>`
        insert into finance.stores (house_id, name) values (${houseId}, ${trip.storeName})
        on conflict do nothing returning id`;
      const storeId =
        store?.id ??
        (
          await tx<{ id: string }[]>`
            select id from finance.stores where house_id = ${houseId} and name = ${trip.storeName}`
        )[0]!.id;
      const paidOn = trip.finishedAt.toISOString().slice(0, 10);
      const expense = async (amount: number, isMust: boolean) => {
        if (amount === 0) return null;
        const id = randomUUID();
        await tx`
          insert into finance.expenses
            (id, house_id, amount, category_id, is_must, paid_on, paid_by, store_id,
             source, source_id)
          values (${id}, ${houseId}, ${amount}, ${current!.category_id}, ${isMust}, ${paidOn},
                  ${trip.finishedBy}, ${storeId}, 'shopping', ${tripId})`;
        await tx`
          insert into finance.expense_months (house_id, expense_id, month, amount)
          values (${houseId}, ${id}, date_trunc('month', ${paidOn}::date)::date, ${amount})`;
        return id;
      };
      const mustExpenseId = await expense(trip.must, true);
      const notMustExpenseId = await expense(trip.notMust, false);
      await tx`
        update shopping.trips set
          finished_at = ${trip.finishedAt}, finished_by = ${trip.finishedBy},
          store_id = ${storeId}, category_id = ${current!.category_id},
          must_amount = ${trip.must}, not_must_amount = ${trip.notMust},
          must_expense_id = ${mustExpenseId}, not_must_expense_id = ${notMustExpenseId},
          going_by = null, going_since = null
        where id = ${tripId}`;
      if (current!.kind === "quick") {
        await tx`update shopping.lists set archived_at = ${trip.finishedAt} where id = ${listId}`;
      } else {
        await tx`insert into shopping.trips (house_id, list_id) values (${houseId}, ${listId})`;
      }
      return { tripId, mustExpenseId, notMustExpenseId };
    });
  } finally {
    await sql.end();
  }
}

/** Whether a list is archived (a finished quick list) or deleted (spec 005, T016). */
export async function listStateOf(
  listId: string,
): Promise<{ archived: boolean; deleted: boolean }> {
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    const [row] = await sql<{ archived: boolean; deleted: boolean }[]>`
      select archived_at is not null as archived, deleted_at is not null as deleted
      from shopping.lists where id = ${listId}`;
    return row!;
  } finally {
    await sql.end();
  }
}

/** Whether a trip is finished (spec 005, T013). */
export async function isFinished(tripId: string): Promise<boolean> {
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    const [row] = await sql<{ finished: boolean }[]>`
      select finished_at is not null as finished from shopping.trips where id = ${tripId}`;
    return row!.finished;
  } finally {
    await sql.end();
  }
}

/** Adds an unchecked item to a trip, as another phone would (the change is announced live; spec 005, T013). */
export async function addTripItem(
  houseId: string,
  tripId: string,
  item: { name: string; group: string },
): Promise<void> {
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    await sql`
      insert into shopping.trip_items (house_id, trip_id, name, group_key)
      values (${houseId}, ${tripId}, ${item.name}, ${item.group})`;
  } finally {
    await sql.end();
  }
}

/**
 * Changes a list's money category for a test (spec 005, T013): "none" takes
 * it away, "hidden" hides it in money settings and keeps it on the list.
 */
export async function setListCategory(listId: string, change: "none" | "hidden"): Promise<void> {
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    if (change === "none") {
      await sql`update shopping.lists set category_id = null where id = ${listId}`;
    } else {
      await sql`
        update finance.categories set hidden = true
        where id = (select category_id from shopping.lists where id = ${listId})`;
    }
  } finally {
    await sql.end();
  }
}

/** A list's money category, by its default key (spec 005, T015). */
export async function listCategoryKeyOf(listId: string): Promise<string | null> {
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    const [row] = await sql<{ key: string | null }[]>`
      select c.default_key as key from shopping.lists l
      left join finance.categories c on c.id = l.category_id
      where l.id = ${listId}`;
    return row!.key;
  } finally {
    await sql.end();
  }
}

/** The size in bytes of a stored photo, from its address in the app ("/photos/…"), or null. */
export async function storedPhotoBytes(address: string): Promise<number | null> {
  const name = address.replace(/^\/photos\//, "");
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    const rows = await sql<{ size: number }[]>`
      select (metadata->>'size')::int as size from storage.objects
      where bucket_id = 'photos' and name = ${name}`;
    return rows[0]?.size ?? null;
  } finally {
    await sql.end();
  }
}

/** A task written straight in the database (spec 007). Returns its id. */
export async function addTaskTo(
  houseId: string,
  task: {
    title: string;
    dueOn?: string;
    status?: "open" | "waiting" | "accepted";
    assigneeId?: string;
    /** Who asked; by default the assignee themself. */
    assignedBy?: string;
    /** An appointment: its start and end, as UTC times (ISO). */
    startsAt?: string;
    endsAt?: string;
    /** Who it's for: member ids. */
    forWhom?: string[];
    /** The event it's linked to. */
    eventId?: string;
    /** A document's renewal task (spec 010): the document and the words before its title. */
    renewal?: { documentId: string; kind: "renew" | "car_test" | "warranty" };
  },
): Promise<string> {
  const id = randomUUID();
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    await sql`
      insert into tasks.tasks (id, house_id, type, title, due_on, starts_at, ends_at, status,
                               assignee_id, assigned_by, event_id, renewal_document_id, renewal_kind)
      values (${id}, ${houseId}, ${task.startsAt ? "appointment" : "todo"}, ${task.title},
              ${task.dueOn ?? null}, ${task.startsAt ?? null}, ${task.endsAt ?? null},
              ${task.status ?? "open"}, ${task.assigneeId ?? null},
              ${task.assignedBy ?? task.assigneeId ?? null}, ${task.eventId ?? null},
              ${task.renewal?.documentId ?? null}, ${task.renewal?.kind ?? null})`;
    for (const memberId of task.forWhom ?? []) {
      await sql`
        insert into tasks.task_for_whom (house_id, task_id, member_id)
        values (${houseId}, ${id}, ${memberId})`;
    }
  } finally {
    await sql.end();
  }
  return id;
}

/** Ends a bill on a day, or takes the end away (null), straight in the database (spec 010, AC-6.5). */
export async function setBillEnd(billId: string, endsOn: string | null): Promise<void> {
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    await sql`update finance.recurring_expenses set ends_on = ${endsOn} where id = ${billId}`;
  } finally {
    await sql.end();
  }
}

/**
 * A document (spec 010), written straight in the database: no renewal task
 * is made for it (the app makes one when it's saved inside its window).
 * Made-up names only, never a real document's number.
 */
export async function addDocumentTo(
  houseId: string,
  document: {
    name: string;
    type: "insurance" | "warranty" | "car_test" | "licence" | "passport" | "id_card" | "other";
    expiresOn: string;
    memberId?: string;
    carLabel?: string;
    leadDays?: number;
    notes?: string;
    billId?: string;
  },
): Promise<string> {
  const id = randomUUID();
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    await sql`
      insert into documents.documents (id, house_id, name, type, member_id, car_label, expires_on,
                                       lead_days, notes, recurring_expense_id)
      values (${id}, ${houseId}, ${document.name}, ${document.type}, ${document.memberId ?? null},
              ${document.carLabel ?? null}, ${document.expiresOn}, ${document.leadDays ?? 30},
              ${document.notes ?? null}, ${document.billId ?? null})`;
  } finally {
    await sql.end();
  }
  return id;
}

/** Points a document at its renewal task, made for its current expiry date (spec 010, research R2). */
export async function linkRenewalTask(documentId: string, taskId: string): Promise<void> {
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    await sql`
      update documents.documents set renewal_task_id = ${taskId}, renewal_for = expires_on
      where id = ${documentId}`;
  } finally {
    await sql.end();
  }
}

/** A document's expiry date as the database has it now (spec 010), as YYYY-MM-DD. */
export async function expiryOf(documentId: string): Promise<string> {
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    const [row] = await sql<{ expires_on: string }[]>`
      select expires_on::text as expires_on from documents.documents where id = ${documentId}`;
    return row!.expires_on;
  } finally {
    await sql.end();
  }
}

/** Cancels a task by a member, straight in the database (spec 007's Cancel, as if pressed). */
export async function cancelTaskIn(taskId: string, by: string): Promise<void> {
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    await sql`
      update tasks.tasks
      set status = 'cancelled', cancelled_at = now(), cancelled_by = ${by}, assignee_id = null
      where id = ${taskId}`;
  } finally {
    await sql.end();
  }
}

/** A row's history in the house's audit log (spec 001): each change's action, who made it, and the row after it. */
export async function auditOf(
  rowId: string,
): Promise<
  { action: string; actorMemberId: string | null; after: Record<string, unknown> | null }[]
> {
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    const rows = await sql<
      { action: string; actor_member_id: string | null; after: Record<string, unknown> | null }[]
    >`select action, actor_member_id, after from platform.audit_log where row_id = ${rowId} order by id`;
    return rows.map((row) => ({
      action: row.action,
      actorMemberId: row.actor_member_id,
      after: row.after,
    }));
  } finally {
    await sql.end();
  }
}

/** Removes a document for good, with its renewal tasks: clean-up after a test in a seeded house. */
/**
 * Stores a small generated file for a document with full access and points
 * the document at it (spec 010, T013): no personal data, just the first bytes
 * its type needs. Returns its path in the `documents` bucket.
 */
export async function addDocumentFile(
  houseId: string,
  documentId: string,
  file: { type: "application/pdf" | "image/webp"; name: string },
): Promise<string> {
  const bytes = new Uint8Array(2000);
  const encoder = new TextEncoder();
  if (file.type === "application/pdf") bytes.set(encoder.encode("%PDF-1.7\n"));
  else {
    bytes.set(encoder.encode("RIFF"));
    bytes.set(encoder.encode("WEBP"), 8);
  }
  const extension = file.type === "application/pdf" ? "pdf" : "webp";
  const path = `${houseId}/documents/${documentId}/${randomUUID()}.${extension}`;
  const response = await fetch(
    `${setting("NEXT_PUBLIC_SUPABASE_URL")}/storage/v1/object/documents/${path}`,
    {
      method: "POST",
      headers: { ...adminHeaders(), "Content-Type": file.type },
      body: bytes,
    },
  );
  if (!response.ok) throw new Error(`Couldn't store the test file: ${response.status}`);
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    await sql`
      update documents.documents
      set file_path = ${path}, file_name = ${file.name}, file_size = ${bytes.length}
      where id = ${documentId}`;
  } finally {
    await sql.end();
  }
  return path;
}

/** Removes a test's stored document files under a document (spec 010). */
async function removeDocumentFiles(sql: postgres.Sql, prefix: string): Promise<void> {
  const files = (
    await sql<{ name: string }[]>`
      select name from storage.objects
      where bucket_id = 'documents' and name like ${`${prefix}%`}`
  ).map((row) => row.name);
  if (files.length > 0) {
    await fetch(`${setting("NEXT_PUBLIC_SUPABASE_URL")}/storage/v1/object/documents`, {
      method: "DELETE",
      headers: adminHeaders(),
      body: JSON.stringify({ prefixes: files }),
    });
  }
}

export async function removeDocument(documentId: string): Promise<void> {
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    const [house] = await sql<{ house_id: string }[]>`
      select house_id from documents.documents where id = ${documentId}`;
    if (house) await removeDocumentFiles(sql, `${house.house_id}/documents/${documentId}/`);
    await sql.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from documents.renewal_snoozes where document_id = ${documentId}`;
      await tx`delete from tasks.tasks where renewal_document_id = ${documentId}`;
      await tx`delete from documents.documents where id = ${documentId}`;
    });
  } finally {
    await sql.end();
  }
}

/** A document's renewal task as the database has it now (spec 010): its id, status, due date and title. */
export async function renewalTasksOf(
  documentId: string,
): Promise<
  { id: string; status: string; dueOn: string | null; title: string; deleted: boolean }[]
> {
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    const rows = await sql<
      { id: string; status: string; due_on: string | null; title: string; deleted: boolean }[]
    >`
      select id, status, due_on::text as due_on, title, deleted_at is not null as deleted
      from tasks.tasks where renewal_document_id = ${documentId} order by created_at`;
    return rows.map((row) => ({
      id: row.id,
      status: row.status,
      dueOn: row.due_on,
      title: row.title,
      deleted: row.deleted,
    }));
  } finally {
    await sql.end();
  }
}

/** Hides one of a house's default money categories, straight in the database (spec 007, T014). */
export async function hideCategory(houseId: string, key: string): Promise<void> {
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    await sql`
      update finance.categories set hidden = true
      where house_id = ${houseId} and default_key = ${key}`;
  } finally {
    await sql.end();
  }
}

/** The undeleted expenses that came from a task, oldest first (spec 007, T014). */
export async function taskExpensesOf(taskId: string): Promise<
  {
    id: string;
    amount: number;
    paidBy: string;
    categoryKey: string | null;
    description: string | null;
  }[]
> {
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    const rows = await sql<
      {
        id: string;
        amount: string;
        paid_by: string;
        category_key: string | null;
        description: string | null;
      }[]
    >`
      select e.id, e.amount, e.paid_by, c.default_key as category_key, e.description
      from finance.expenses e left join finance.categories c on c.id = e.category_id
      where e.source = 'task' and e.source_id = ${taskId} and e.deleted_at is null
      order by e.created_at`;
    return rows.map((row) => ({
      id: row.id,
      amount: Number(row.amount),
      paidBy: row.paid_by,
      categoryKey: row.category_key,
      description: row.description,
    }));
  } finally {
    await sql.end();
  }
}

/** An all-day event, or one over several days, added straight in the database (spec 007). */
export async function addEventTo(
  houseId: string,
  event: {
    title: string;
    location?: string;
    /** Member ids, and guests by name. */
    participants?: string[];
    guests?: string[];
  } & (
    | { startOn: string; endOn?: string; startsAt?: undefined; endsAt?: undefined }
    | {
        /** A time slot, as UTC times (ISO). */
        startsAt: string;
        endsAt?: string;
        startOn?: undefined;
        endOn?: undefined;
      }
  ),
): Promise<string> {
  const id = randomUUID();
  const kind = event.startsAt ? "slot" : event.endOn ? "days" : "all_day";
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    await sql`
      insert into tasks.events (id, house_id, title, kind, start_on, end_on, starts_at, ends_at, location)
      values (${id}, ${houseId}, ${event.title}, ${kind},
              ${event.startOn ?? null}, ${event.endOn ?? null},
              ${event.startsAt ?? null}, ${event.endsAt ?? null}, ${event.location ?? null})`;
    for (const memberId of event.participants ?? []) {
      await sql`
        insert into tasks.event_participants (house_id, event_id, member_id)
        values (${houseId}, ${id}, ${memberId})`;
    }
    for (const guest of event.guests ?? []) {
      await sql`
        insert into tasks.event_participants (house_id, event_id, guest_name)
        values (${houseId}, ${id}, ${guest})`;
    }
  } finally {
    await sql.end();
  }
  return id;
}

/** A comment on a task, written straight in the database (spec 007, T021). */
export async function addCommentTo(
  houseId: string,
  taskId: string,
  authorId: string,
  body: string,
): Promise<void> {
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    await sql`
      insert into tasks.comments (house_id, task_id, author_id, body)
      values (${houseId}, ${taskId}, ${authorId}, ${body})`;
  } finally {
    await sql.end();
  }
}

/** A weekly series taking turns between `rotation` in order, without occurrences (spec 007, T021). */
export async function addSeriesTo(
  houseId: string,
  series: { title: string; startsOn: string; rotation: string[] },
): Promise<string> {
  const id = randomUUID();
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    await sql`
      insert into tasks.series (id, house_id, frequency, weekdays, starts_on, type, title)
      values (${id}, ${houseId}, 'weekly', '{0,3}', ${series.startsOn}, 'todo', ${series.title})`;
    for (const [position, memberId] of series.rotation.entries()) {
      await sql`
        insert into tasks.series_rotation (house_id, series_id, member_id, position)
        values (${houseId}, ${id}, ${memberId}, ${position})`;
    }
  } finally {
    await sql.end();
  }
  return id;
}

/** Who takes turns in a series now, in order. */
export async function rotationOf(seriesId: string): Promise<string[]> {
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    const rows = await sql<{ member_id: string }[]>`
      select member_id from tasks.series_rotation
       where series_id = ${seriesId} and deleted_at is null
       order by position`;
    return rows.map((row) => row.member_id);
  } finally {
    await sql.end();
  }
}

/** One occurrence of a repeating task, as stored (spec 007, T020). */
export type E2eOccurrence = {
  id: string;
  title: string;
  occursOn: string;
  number: number;
  assigneeId: string | null;
  status: string;
  deleted: boolean;
};

/** Every occurrence of a house's repeating tasks, deleted ones included, by date. */
export async function occurrencesOf(houseId: string): Promise<E2eOccurrence[]> {
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    const rows = await sql<
      {
        id: string;
        title: string;
        occurs_on: string;
        occurrence_number: number;
        assignee_id: string | null;
        status: string;
        deleted: boolean;
      }[]
    >`
      select id, title, occurs_on::text, occurrence_number, assignee_id, status,
             deleted_at is not null as deleted
        from tasks.tasks
       where house_id = ${houseId} and series_id is not null
       order by occurs_on, deleted_at nulls first`;
    return rows.map((row) => ({
      id: row.id,
      title: row.title,
      occursOn: row.occurs_on,
      number: row.occurrence_number,
      assigneeId: row.assignee_id,
      status: row.status,
      deleted: row.deleted,
    }));
  } finally {
    await sql.end();
  }
}

/**
 * `test` with:
 * - `member`: a throwaway member in the project's language, removed afterwards;
 * - `newcomer`: a login without a house that may create one (spec 002);
 * - `outsider`: a login without a house that may not.
 * Each is made only for the tests that use it.
 */
/**
 * Delays every request the page makes by `ms` before it reaches the server
 * (spec 006, T005: "a slow connection"). Playwright holds each request in the
 * browser, so nothing is sent until the delay ends. Returns a function that
 * stops delaying new requests; ones already held still go after their delay.
 */
export async function slowNetwork(page: Page, ms: number): Promise<() => Promise<void>> {
  const handler = async (route: Route) => {
    await new Promise((resolve) => setTimeout(resolve, ms));
    await route.continue().catch(() => undefined);
  };
  await page.route("**/*", handler);
  return () => page.unroute("**/*", handler);
}

export const test = base.extend<{
  member: E2eMember;
  newcomer: E2eNewcomer;
  outsider: E2eNewcomer;
}>({
  /**
   * Opening an address waits out the app's own refresh. A live screen draws
   * itself again from the server when its channel joins or a change arrives
   * (spec 005), and on iPhone (WebKit) that counts as a navigation, which
   * cuts off a `page.goto` started at the same moment. A person opening a
   * page then just sees it load; here the address is opened again, up to
   * four times (`openAfterSave`), and the test still checks what it shows.
   */
  page: async ({ page }, provide) => {
    const goto = page.goto.bind(page);
    page.goto = (url, options) => gotoPastRefreshes(page, () => goto(url, options));
    await provide(page);
  },
  member: async ({}, provide, testInfo) => {
    const member = await createMember(isHebrew(testInfo.project.use.locale) ? "he" : "en");
    await provide(member);
    await removeMember(member);
  },
  newcomer: async ({}, provide) => {
    const newcomer = await createNewcomer(true);
    await provide(newcomer);
    await removeNewcomer(newcomer);
  },
  outsider: async ({}, provide) => {
    const outsider = await createNewcomer(false);
    await provide(outsider);
    await removeNewcomer(outsider);
  },
});

export { expect } from "@playwright/test";

/** What's in a house's money in one month, and its own categories (spec 015). */
export async function moneyIn(houseId: string, month: string) {
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    const expenses = await sql<
      { id: string; amount: number; day: number; description: string | null; paidBy: string }[]
    >`
      select id, amount::int as amount, extract(day from paid_on)::int as day, description,
             paid_by as "paidBy"
      from finance.expenses
      where house_id = ${houseId} and to_char(paid_on, 'YYYY-MM') = ${month} and deleted_at is null
      order by paid_on, amount`;
    const incomes = await sql<{ id: string; amount: number; memberId: string | null }[]>`
      select id, amount::int as amount, member_id as "memberId" from finance.income_entries
      where house_id = ${houseId} and to_char(month, 'YYYY-MM') = ${month} and deleted_at is null
      order by amount`;
    const categories = await sql<{ name: string }[]>`
      select name from finance.categories
      where house_id = ${houseId} and name is not null and deleted_at is null`;
    return {
      expenses: [...expenses],
      incomes: [...incomes],
      newCategories: categories.map(({ name }) => name),
    };
  } finally {
    await sql.end();
  }
}

/** Someone else deletes a default category that has nothing in it, straight in the database. */
export async function deleteCategory(houseId: string, key: string): Promise<void> {
  const sql = postgres(setting("DATABASE_URL"), { max: 1, onnotice: () => {} });
  try {
    await sql`
      update finance.categories set deleted_at = now()
      where house_id = ${houseId} and default_key = ${key}`;
  } finally {
    await sql.end();
  }
}
