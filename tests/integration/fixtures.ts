/**
 * Test houses, members and logins for the integration tests (spec 001, T017).
 *
 * Each test file makes its own, with random ids and emails, so files don't
 * depend on each other or on the seed. Household rows can't be deleted (that's
 * the point of soft delete), so clean-up switches the database's triggers off
 * for its own connection only (session_replication_role = replica), removes
 * exactly what the file created, and removes the logins.
 */
import { randomBytes, randomInt, randomUUID } from "node:crypto";

import { sql } from "kysely";
import { inject } from "vitest";

import { createDb, type Database } from "@/lib/db/client";
import type { SignedInUser } from "@/lib/db/transaction";

export type TestMember = {
  user: SignedInUser;
  memberId: string;
  houseId: string;
  email: string;
  password: string;
};

/** Every finance table (spec 003, data-model.md), in an order that respects their references. */
export const FINANCE_TABLES = [
  "finance.categories",
  "finance.stores",
  "finance.tags",
  "finance.expenses",
  "finance.expense_months",
  "finance.expense_for_whom",
  "finance.expense_tags",
  "finance.refunds",
  "finance.recurring_expenses",
  "finance.recurring_expense_versions",
  "finance.recurring_periods",
  "finance.incomes",
  "finance.income_versions",
  "finance.income_entries",
  "finance.budgets",
  "finance.budget_alerts_sent",
] as const;

export type FinanceTable = (typeof FINANCE_TABLES)[number];

/** Every shopping table (spec 005, data-model.md), in an order that respects their references. */
export const SHOPPING_TABLES = [
  "shopping.lists",
  "shopping.regular_items",
  "shopping.trips",
  "shopping.trip_items",
] as const;

export type ShoppingTable = (typeof SHOPPING_TABLES)[number];

/** Every tasks table (spec 007, data-model.md), in an order that respects their references. */
export const TASKS_TABLES = [
  "tasks.events",
  "tasks.event_participants",
  "tasks.series",
  "tasks.series_rotation",
  "tasks.series_acceptances",
  "tasks.tasks",
  "tasks.task_for_whom",
  "tasks.comments",
  "tasks.task_photos",
  "tasks.event_photos",
] as const;

export type TasksTable = (typeof TASKS_TABLES)[number];

/** Every notifications table (spec 008, data-model.md), in an order that respects their references. */
export const NOTIFICATIONS_TABLES = [
  "notifications.push_subscriptions",
  "notifications.queue",
  "notifications.deliveries",
  "notifications.preferences",
  "notifications.quiet_hours",
] as const;

export type NotificationsTable = (typeof NOTIFICATIONS_TABLES)[number];

/** Every documents table (spec 010, data-model.md), in an order that respects their references. */
export const DOCUMENTS_TABLES = ["documents.documents", "documents.renewal_snoozes"] as const;

export type DocumentsTable = (typeof DOCUMENTS_TABLES)[number];

/** Every google table (specs 011 and 013, data-model.md), in an order that respects their references. */
export const GOOGLE_TABLES = [
  "google.drive_connections",
  "google.drive_tokens",
  "google.spreadsheets",
  "google.export_runs",
  "google.calendar_connections",
  "google.calendar_tokens",
  "google.calendar_entries",
] as const;

export type GoogleTable = (typeof GOOGLE_TABLES)[number];

/** Every assistant table (spec 016, data-model.md), in an order that respects their references. */
export const ASSISTANT_TABLES = [
  "assistant.house_settings",
  "assistant.telegram_links",
  "assistant.connect_links",
  "assistant.messages",
  "assistant.message_results",
  "assistant.open_questions",
] as const;

export type AssistantTable = (typeof ASSISTANT_TABLES)[number];

/** One row in a finance table: its id, and the columns that made it (house_id included). */
export type FinanceRow = { id: string; values: Record<string, unknown> };

const adminHeaders = () => ({
  apikey: inject("serviceRoleKey"),
  Authorization: `Bearer ${inject("serviceRoleKey")}`,
  "Content-Type": "application/json",
});

export function requireSupabaseApi(): void {
  if (!inject("supabaseUrl")) {
    throw new Error("These tests need Supabase's sign-in service and API: run npm run db:start.");
  }
}

/** A login made through Supabase's sign-in service, with a random password. */
async function createLogin(email: string, password: string): Promise<string> {
  const response = await fetch(`${inject("supabaseUrl")}/auth/v1/admin/users`, {
    method: "POST",
    headers: adminHeaders(),
    body: JSON.stringify({ email, password, email_confirm: true }),
  });
  if (!response.ok) throw new Error(`Couldn't create a test login (HTTP ${response.status}).`);
  return ((await response.json()) as { id: string }).id;
}

async function deleteLogin(id: string): Promise<void> {
  await fetch(`${inject("supabaseUrl")}/auth/v1/admin/users/${id}`, {
    method: "DELETE",
    headers: adminHeaders(),
  });
}

/** The access token a member's phone would hold after signing in. */
export async function signIn(member: TestMember): Promise<string> {
  const response = await fetch(`${inject("supabaseUrl")}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: inject("anonKey"), "Content-Type": "application/json" },
    body: JSON.stringify({ email: member.email, password: member.password }),
  });
  if (!response.ok) throw new Error(`Test sign-in failed (HTTP ${response.status}).`);
  return ((await response.json()) as { access_token: string }).access_token;
}

/**
 * Runs `work` with exactly these release switches on in production, in one
 * transaction that's undone at the end: the switches are everyone's. The
 * database it's given puts every transaction of `work` inside that one.
 */
export async function withSwitches(
  db: Database,
  on: readonly string[],
  work: (db: Database) => Promise<void>,
): Promise<void> {
  const undo = new Error(`undo ${randomUUID()}`);
  await db
    .transaction()
    .execute(async (tx) => {
      await sql`
        update platform.release_switches set enabled_in_production = feature = any(${on}::text[])`.execute(
        tx,
      );
      const inside = {
        transaction: () => ({
          setIsolationLevel: () => ({
            execute: (step: (inner: typeof tx) => Promise<unknown>) => step(tx),
          }),
        }),
      } as unknown as Database;
      await work(inside);
      throw undo;
    })
    .catch((error: unknown) => {
      if (error !== undo) throw error;
    });
}

export class Fixtures {
  readonly db: Database = createDb({ connectionString: inject("databaseUrl") });
  private readonly houses: string[] = [];
  private readonly members: string[] = [];
  private readonly logins: string[] = [];
  private readonly houseCreators: string[] = [];

  /** A new house with one adult member who can sign in. */
  async houseWithMember(name: string): Promise<TestMember> {
    const houseId = randomUUID();
    const memberId = randomUUID();
    const email = `it-${randomUUID()}@example.com`;
    const password = randomBytes(18).toString("base64url");
    const userId = await createLogin(email, password);
    this.logins.push(userId);
    await sql`insert into identity.houses (id, name) values (${houseId}, ${name})`.execute(this.db);
    this.houses.push(houseId);
    await sql`
      insert into identity.members (id, house_id, user_id, display_name, color, role)
      values (${memberId}, ${houseId}, ${userId}, ${`${name} adult`}, 1, 'adult')`.execute(this.db);
    this.members.push(memberId);
    return { user: { id: userId, email }, memberId, houseId, email, password };
  }

  /** Another member who can sign in, in an existing house (spec 002). */
  async memberWithLogin(
    houseId: string,
    role: "admin" | "adult",
    name: string,
  ): Promise<TestMember> {
    const memberId = randomUUID();
    const email = `it-${randomUUID()}@example.com`;
    const password = randomBytes(18).toString("base64url");
    const userId = await createLogin(email, password);
    this.logins.push(userId);
    await sql`
      insert into identity.members (id, house_id, user_id, display_name, color, role)
      values (${memberId}, ${houseId}, ${userId}, ${name}, 2, ${role})`.execute(this.db);
    this.members.push(memberId);
    return { user: { id: userId, email }, memberId, houseId, email, password };
  }

  /**
   * A house with one adult and the default money categories (spec 003), as a
   * house created through the app has them. `categories` maps each default
   * key ("supermarket", "housing" …) to its id.
   */
  async moneyHouse(name: string): Promise<TestMember & { categories: Record<string, string> }> {
    const member = await this.houseWithMember(name);
    await sql`select finance.add_default_categories(${member.houseId}::uuid)`.execute(this.db);
    const { rows } = await sql<{ id: string; default_key: string }>`
      select id, default_key from finance.categories where house_id = ${member.houseId}`.execute(
      this.db,
    );
    return {
      ...member,
      categories: Object.fromEntries(rows.map((row) => [row.default_key, row.id])),
    };
  }

  /** A kid (no login) in an existing house (spec 002): can be "for whom", never a payer. */
  async kidIn(houseId: string, name: string): Promise<string> {
    const memberId = randomUUID();
    await sql`
      insert into identity.members (id, house_id, display_name, color, role)
      values (${memberId}, ${houseId}, ${name}, 4, 'kid')`.execute(this.db);
    this.members.push(memberId);
    return memberId;
  }

  /** A member who could sign in but was removed from the house (spec 003, AC-9.2). */
  async removedMemberWithLogin(houseId: string, name: string): Promise<TestMember> {
    const memberId = randomUUID();
    const email = `it-${randomUUID()}@example.com`;
    const password = randomBytes(18).toString("base64url");
    const userId = await createLogin(email, password);
    this.logins.push(userId);
    await sql`
      insert into identity.members (id, house_id, user_id, display_name, color, role, removed_at, removed_reason)
      values (${memberId}, ${houseId}, ${userId}, ${name}, 3, 'adult', now(), 'removed')`.execute(
      this.db,
    );
    this.members.push(memberId);
    return { user: { id: userId, email }, memberId, houseId, email, password };
  }

  /**
   * One row in every finance table of a house (spec 003), written directly,
   * so tests can try to read and change them as someone else. The expense
   * and its refund come with their month rows in one transaction, so the
   * commit-time check (research R3) is satisfied.
   */
  async financeRowsIn(
    houseId: string,
    memberId: string,
  ): Promise<Record<FinanceTable, FinanceRow>> {
    const id = () => randomUUID();
    const house = { house_id: houseId };
    const rows = {} as Record<FinanceTable, FinanceRow>;
    const add = (table: FinanceTable, values: Record<string, unknown>) => {
      rows[table] = { id: id(), values: { ...house, ...values } };
      return rows[table].id;
    };
    const category = add("finance.categories", {
      name: `Isolation ${randomUUID().slice(0, 8)}`,
      emoji: "🧪",
      // A colour none of the default categories has (decision #91).
      color: 24,
      sort_order: 99,
    });
    const store = add("finance.stores", { name: `Store ${randomUUID().slice(0, 8)}` });
    const tag = add("finance.tags", { name: `Tag ${randomUUID().slice(0, 8)}` });
    const expense = add("finance.expenses", {
      amount: 1000,
      category_id: category,
      paid_on: "2027-03-10",
      paid_by: memberId,
      store_id: store,
    });
    add("finance.expense_months", {
      expense_id: expense,
      month: "2027-03-01",
      amount: 1000,
      refunded: 100,
    });
    add("finance.expense_for_whom", { expense_id: expense, member_id: memberId });
    add("finance.expense_tags", { expense_id: expense, tag_id: tag });
    add("finance.refunds", { expense_id: expense, amount: 100, received_on: "2027-04-01" });
    const bill = add("finance.recurring_expenses", {
      name: "Isolation bill",
      frequency: "monthly",
      counting: "paid_month",
      is_fixed: true,
      first_due_on: "2027-01-10",
    });
    add("finance.recurring_expense_versions", {
      recurring_expense_id: bill,
      effective_from: "2027-01-01",
      amount: 5000,
      category_id: category,
      is_must: true,
      payer_id: memberId,
    });
    add("finance.recurring_periods", {
      recurring_expense_id: bill,
      due_month: "2027-02-01",
      status: "expected",
    });
    const income = add("finance.incomes", {
      name: "Isolation income",
      member_id: memberId,
      starts_month: "2027-01-01",
    });
    add("finance.income_versions", {
      income_id: income,
      effective_month: "2027-01-01",
      amount: 800000,
    });
    add("finance.income_entries", {
      source: "recurring",
      income_id: income,
      member_id: memberId,
      month: "2027-01-01",
      received_on: "2027-01-01",
      amount: 800000,
    });
    add("finance.budgets", { category_id: category, starts_on: "2027-03-01", amount: 80000 });
    add("finance.budget_alerts_sent", {
      category_id: category,
      month: "2027-03-01",
      threshold: 80,
    });

    await this.db.transaction().execute(async (tx) => {
      for (const table of FINANCE_TABLES) {
        await tx
          .insertInto(table)
          .values({ id: rows[table].id, ...rows[table].values } as never)
          .execute();
      }
    });
    return rows;
  }

  /**
   * One row in every shopping table of a house (spec 005), written directly,
   * so tests can try to read and change them as someone else. The list is a
   * named recurring list, so it doesn't clash with the house's Supermarket
   * list and can have regular items.
   */
  async shoppingRowsIn(houseId: string): Promise<Record<ShoppingTable, FinanceRow>> {
    const house = { house_id: houseId };
    const rows = {} as Record<ShoppingTable, FinanceRow>;
    const add = (table: ShoppingTable, values: Record<string, unknown>) => {
      rows[table] = { id: randomUUID(), values: { ...house, ...values } };
      return rows[table].id;
    };
    const list = add("shopping.lists", {
      kind: "recurring",
      name: `Isolation ${randomUUID().slice(0, 8)}`,
    });
    add("shopping.regular_items", { list_id: list, name: "Milk", group_key: "dairy" });
    const trip = add("shopping.trips", { list_id: list });
    add("shopping.trip_items", {
      trip_id: trip,
      name: "Milk",
      group_key: "dairy",
      regular_item_id: rows["shopping.regular_items"].id,
    });

    await this.db.transaction().execute(async (tx) => {
      for (const table of SHOPPING_TABLES) {
        await tx
          .insertInto(table)
          .values({ id: rows[table].id, ...rows[table].values } as never)
          .execute();
      }
    });
    return rows;
  }

  /**
   * One row in every tasks table of a house (spec 007), written directly, so
   * tests can try to read and change them as someone else. `memberId` is an
   * active member of that house: the assignee, the rotation, the author.
   */
  async tasksRowsIn(houseId: string, memberId: string): Promise<Record<TasksTable, FinanceRow>> {
    const house = { house_id: houseId };
    const rows = {} as Record<TasksTable, FinanceRow>;
    const add = (table: TasksTable, values: Record<string, unknown>) => {
      rows[table] = { id: randomUUID(), values: { ...house, ...values } };
      return rows[table].id;
    };
    const event = add("tasks.events", {
      title: "Holiday meal",
      kind: "all_day",
      start_on: "2027-01-01",
    });
    add("tasks.event_participants", { event_id: event, guest_name: "Grandma" });
    const series = add("tasks.series", {
      frequency: "weekly",
      weekdays: [0, 3],
      starts_on: "2027-01-03",
      type: "todo",
      title: "Take out the trash",
    });
    add("tasks.series_rotation", { series_id: series, member_id: memberId, position: 0 });
    add("tasks.series_acceptances", { series_id: series, member_id: memberId });
    const task = add("tasks.tasks", {
      type: "todo",
      title: "Fix the sink",
      status: "accepted",
      assignee_id: memberId,
      assigned_by: memberId,
      event_id: event,
    });
    add("tasks.task_for_whom", { task_id: task, member_id: memberId });
    add("tasks.comments", { task_id: task, author_id: memberId, body: "Need a new washer" });
    // Only rows: no file is stored, so nothing is left in the bucket.
    add("tasks.task_photos", {
      task_id: task,
      path: `${houseId}/tasks/${task}/${randomUUID()}.webp`,
      size: 1000,
    });
    add("tasks.event_photos", {
      event_id: event,
      path: `${houseId}/events/${event}/${randomUUID()}.webp`,
      size: 1000,
    });

    await this.db.transaction().execute(async (tx) => {
      for (const table of TASKS_TABLES) {
        await tx
          .insertInto(table)
          .values({ id: rows[table].id, ...rows[table].values } as never)
          .execute();
      }
    });
    return rows;
  }

  /**
   * One row in every notifications table of a house (spec 008), written
   * directly, so tests can try to read and change them as someone else. Every
   * row belongs to `memberId`, an active member of that house.
   */
  async notificationsRowsIn(
    houseId: string,
    memberId: string,
  ): Promise<Record<NotificationsTable, FinanceRow>> {
    const mine = { house_id: houseId, member_id: memberId };
    const rows = {} as Record<NotificationsTable, FinanceRow>;
    const add = (table: NotificationsTable, values: Record<string, unknown>) => {
      rows[table] = { id: randomUUID(), values: { ...mine, ...values } };
      return rows[table].id;
    };
    const device = add("notifications.push_subscriptions", {
      endpoint: `https://fcm.googleapis.com/fcm/send/${randomUUID()}`,
      // Made up at run time: key-shaped text is never committed (the secret scan).
      p256dh: randomBytes(65).toString("base64url"),
      auth: randomBytes(16).toString("base64url"),
      label: "Android",
    });
    const notification = add("notifications.queue", {
      type: "test",
      link: "/profile/notifications",
    });
    add("notifications.deliveries", { queue_id: notification, subscription_id: device });
    add("notifications.preferences", { type: "going_shopping", enabled: false });
    add("notifications.quiet_hours", { start_time: "22:00", end_time: "07:00" });

    await this.db.transaction().execute(async (tx) => {
      for (const table of NOTIFICATIONS_TABLES) {
        await tx
          .insertInto(table)
          .values({ id: rows[table].id, ...rows[table].values } as never)
          .execute();
      }
    });
    return rows;
  }

  /**
   * One row in every documents table of a house (spec 010), written
   * directly, so tests can try to read and change them as someone else. The
   * snooze belongs to `memberId`, an active member of that house.
   */
  async documentsRowsIn(
    houseId: string,
    memberId: string,
  ): Promise<Record<DocumentsTable, FinanceRow>> {
    const house = { house_id: houseId };
    const rows = {} as Record<DocumentsTable, FinanceRow>;
    const add = (table: DocumentsTable, values: Record<string, unknown>) => {
      rows[table] = { id: randomUUID(), values: { ...house, ...values } };
      return rows[table].id;
    };
    const document = add("documents.documents", {
      name: "Isolation insurance",
      type: "insurance",
      expires_on: "2027-03-31",
    });
    add("documents.renewal_snoozes", {
      member_id: memberId,
      document_id: document,
      task_id: randomUUID(),
      remind_at: new Date("2027-03-02T07:00:00Z"),
    });

    await this.db.transaction().execute(async (tx) => {
      for (const table of DOCUMENTS_TABLES) {
        await tx
          .insertInto(table)
          .values({ id: rows[table].id, ...rows[table].values } as never)
          .execute();
      }
    });
    return rows;
  }

  /**
   * One row in every google table of a house (specs 011 and 013), written directly,
   * so tests can try to read and change them as someone else. They belong to
   * `memberId`, an active adult of that house. The tokens are random bytes.
   */
  async googleRowsIn(houseId: string, memberId: string): Promise<Record<GoogleTable, FinanceRow>> {
    const rows = {} as Record<GoogleTable, FinanceRow>;
    const add = (table: GoogleTable, values: Record<string, unknown>) => {
      rows[table] = { id: randomUUID(), values: { house_id: houseId, ...values } };
      return rows[table].id;
    };
    const connection = add("google.drive_connections", {
      member_id: memberId,
      google_email: `drive-${randomUUID()}@example.com`,
    });
    add("google.drive_tokens", { connection_id: connection, secret: randomBytes(64) });
    const spreadsheet = add("google.spreadsheets", {
      member_id: memberId,
      connection_id: connection,
      google_file_id: randomBytes(24).toString("base64url"),
      language: "he",
    });
    add("google.export_runs", {
      member_id: memberId,
      spreadsheet_id: spreadsheet,
      kind: "export",
      result: "ok",
      finished_at: new Date(),
    });
    const calendar = add("google.calendar_connections", {
      member_id: memberId,
      google_email: `calendar-${randomUUID()}@example.com`,
      syncs_from: "2027-01-01",
      calendar_id: `${randomBytes(16).toString("hex")}@group.calendar.google.com`,
    });
    add("google.calendar_tokens", { connection_id: calendar, secret: randomBytes(64) });
    add("google.calendar_entries", {
      member_id: memberId,
      connection_id: calendar,
      source_type: "task",
      source_id: randomUUID(),
      google_event_id: randomBytes(16).toString("hex"),
      last_day: "2027-01-05",
    });

    await this.db.transaction().execute(async (tx) => {
      for (const table of GOOGLE_TABLES) {
        await tx
          .insertInto(table)
          .values({ id: rows[table].id, ...rows[table].values } as never)
          .execute();
      }
    });
    return rows;
  }

  /**
   * One row in every assistant table of a house (spec 016), written directly, so
   * tests can try to read and change them as someone else. They belong to
   * `memberId`, an active adult of that house.
   */
  async assistantRowsIn(
    houseId: string,
    memberId: string,
  ): Promise<Record<AssistantTable, FinanceRow>> {
    const rows = {} as Record<AssistantTable, FinanceRow>;
    const add = (table: AssistantTable, values: Record<string, unknown>) => {
      rows[table] = { id: randomUUID(), values: { house_id: houseId, ...values } };
      return rows[table].id;
    };
    const number = () => randomInt(1, 2 ** 47);
    add("assistant.house_settings", { is_on: true });
    add("assistant.telegram_links", {
      member_id: memberId,
      telegram_user_id: number(),
      telegram_name: "@isolation",
    });
    add("assistant.connect_links", {
      member_id: memberId,
      code_hash: randomBytes(32).toString("hex"),
    });
    const message = add("assistant.messages", {
      member_id: memberId,
      chat_id: number(),
      message_id: number(),
    });
    add("assistant.message_results", {
      message_id: message,
      position: 0,
      kind: "task",
      record_id: randomUUID(),
    });
    add("assistant.open_questions", {
      member_id: memberId,
      message_id: message,
      asks_for: "time",
      waiting: sql`'[]'::jsonb`,
    });

    await this.db.transaction().execute(async (tx) => {
      for (const table of ASSISTANT_TABLES) {
        await tx
          .insertInto(table)
          .values({ id: rows[table].id, ...rows[table].values } as never)
          .execute();
      }
    });
    return rows;
  }

  /** Puts an email on the allowlist of people who may create a house (spec 002). */
  async allowHouseCreation(email: string): Promise<void> {
    await sql`insert into platform.house_creators (email) values (${email.toLowerCase()})`.execute(
      this.db,
    );
    this.houseCreators.push(email.toLowerCase());
  }

  /** A house the test made through the app (createHouse), to remove at clean-up. */
  trackHouse(houseId: string): void {
    this.houses.push(houseId);
  }

  /** A login that isn't in any house (AC-1.8). */
  async loginWithoutHouse(): Promise<SignedInUser & { email: string; password: string }> {
    const email = `it-${randomUUID()}@example.com`;
    const password = randomBytes(18).toString("base64url");
    const id = await createLogin(email, password);
    this.logins.push(id);
    return { id, email, password };
  }

  /**
   * A throwaway household table, set up like every real one with
   * platform.enable_household_table, for testing the rules on full
   * add/change/delete/restore (the identity tables are mostly read-only to
   * the app in this spec).
   */
  async notesTable(): Promise<string> {
    await sql`create schema if not exists integration_household`.execute(this.db);
    await sql`grant usage on schema integration_household to authenticated`.execute(this.db);
    await sql`
      create table if not exists integration_household.household_notes (
        id uuid primary key default gen_random_uuid(),
        house_id uuid not null references identity.houses (id),
        text text not null,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now(),
        created_by uuid, updated_by uuid,
        deleted_at timestamptz, deleted_by uuid
      )`.execute(this.db);
    const enabled = await sql<{ n: number }>`
      select count(*)::int as n from pg_trigger
      where tgrelid = 'integration_household.household_notes'::regclass and tgname = 'write_audit_log'`.execute(
      this.db,
    );
    if (enabled.rows[0]?.n === 0) {
      await sql`select platform.enable_household_table('integration_household.household_notes')`.execute(
        this.db,
      );
    }
    return "integration_household.household_notes";
  }

  /** Removes everything this file created, triggers off for this connection only. */
  async cleanUp(): Promise<void> {
    await this.db.connection().execute(async (connection) => {
      await sql`set session_replication_role = replica`.execute(connection);
      try {
        if (this.houses.length > 0) {
          await sql`delete from platform.audit_log where house_id = any(${this.houses}::uuid[])`.execute(
            connection,
          );
          await sql`delete from integration_household.household_notes where house_id = any(${this.houses}::uuid[])`
            .execute(connection)
            .catch(() => undefined);
          for (const table of [...ASSISTANT_TABLES].reverse()) {
            await sql`delete from ${sql.table(table)} where house_id = any(${this.houses}::uuid[])`.execute(
              connection,
            );
          }
          for (const table of [...GOOGLE_TABLES].reverse()) {
            await sql`delete from ${sql.table(table)} where house_id = any(${this.houses}::uuid[])`.execute(
              connection,
            );
          }
          for (const table of [...DOCUMENTS_TABLES].reverse()) {
            await sql`delete from ${sql.table(table)} where house_id = any(${this.houses}::uuid[])`.execute(
              connection,
            );
          }
          for (const table of [...NOTIFICATIONS_TABLES].reverse()) {
            await sql`delete from ${sql.table(table)} where house_id = any(${this.houses}::uuid[])`.execute(
              connection,
            );
          }
          for (const table of [...TASKS_TABLES].reverse()) {
            await sql`delete from ${sql.table(table)} where house_id = any(${this.houses}::uuid[])`.execute(
              connection,
            );
          }
          for (const table of [...SHOPPING_TABLES].reverse()) {
            await sql`delete from ${sql.table(table)} where house_id = any(${this.houses}::uuid[])`.execute(
              connection,
            );
          }
          for (const table of [...FINANCE_TABLES].reverse()) {
            await sql`delete from ${sql.table(table)} where house_id = any(${this.houses}::uuid[])`.execute(
              connection,
            );
          }
          await sql`delete from identity.invites where house_id = any(${this.houses}::uuid[])`.execute(
            connection,
          );
          await sql`delete from identity.setup_steps where house_id = any(${this.houses}::uuid[])`.execute(
            connection,
          );
          await sql`delete from identity.members where house_id = any(${this.houses}::uuid[])`.execute(
            connection,
          );
          await sql`delete from identity.houses where id = any(${this.houses}::uuid[])`.execute(
            connection,
          );
        }
      } finally {
        await sql`set session_replication_role = origin`.execute(connection);
      }
    });
    if (this.houseCreators.length > 0) {
      await sql`delete from platform.house_creators where email = any(${this.houseCreators})`.execute(
        this.db,
      );
    }
    for (const id of this.logins) await deleteLogin(id);
    await this.db.destroy();
  }
}
