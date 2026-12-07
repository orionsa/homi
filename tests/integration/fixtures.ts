/**
 * Test houses, members and logins for the integration tests (spec 001, T017).
 *
 * Each test file makes its own, with random ids and emails, so files don't
 * depend on each other or on the seed. Household rows can't be deleted (that's
 * the point of soft delete), so clean-up switches the database's triggers off
 * for its own connection only (session_replication_role = replica), removes
 * exactly what the file created, and removes the logins.
 */
import { randomBytes, randomUUID } from "node:crypto";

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
  async loginWithoutHouse(): Promise<SignedInUser> {
    const email = `it-${randomUUID()}@example.com`;
    const id = await createLogin(email, randomBytes(18).toString("base64url"));
    this.logins.push(id);
    return { id, email };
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
