import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";

import { generateSecret } from "../../scripts/setup-local.ts";
import { seed, type SeedSettings } from "../../scripts/seed.ts";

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
      left join identity.members m on m.user_id = u.id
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
});
