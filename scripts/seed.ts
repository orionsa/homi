/**
 * Creates the test houses, members and logins (spec 001, FR-034, FR-035;
 * research R15; data-model.md "Seed data").
 *
 * Local and test only: refuses to run when HOMI_ENV is "production". Safe to
 * run again: existing logins get the current password, houses and members
 * are put back as documented (members keep their language and theme), even
 * after manual testing moved the logins around (see putLoginsBack).
 * Passwords come from TEST_USER_PASSWORD and are never printed.
 *
 * Usage: npm run seed   (reads .env.local; `npm run setup:local` writes it)
 * Written in plain TypeScript that Node 24 runs directly (no build step).
 */
import { fileURLToPath } from "node:url";
import postgres from "postgres";

import { seedBudgets } from "./seed-budgets.ts";
import { seedDocuments, storeSeedFiles, type SeedFile } from "./seed-documents.ts";
import { seedMoney } from "./seed-money.ts";
import { seedNotifications } from "./seed-notifications.ts";
import { seedShopping } from "./seed-shopping.ts";
import { seedTasks } from "./seed-tasks.ts";

/** The documented seed (data-model.md). Fixed ids so re-running updates in place. */
export const SEED_HOUSES = [
  { id: "5eed0000-0000-4000-8000-00000000000a", name: "Test House A" },
  { id: "5eed0000-0000-4000-8000-00000000000b", name: "Test House B" },
] as const;

export const SEED_MEMBERS = [
  {
    id: "5eed0000-0000-4000-8000-0000000000a1",
    house: "Test House A",
    displayName: "Admin A",
    role: "admin",
    color: 6,
    email: "admin.a@example.com",
  },
  {
    id: "5eed0000-0000-4000-8000-0000000000a2",
    house: "Test House A",
    displayName: "Adult A",
    role: "adult",
    color: 9,
    email: "adult.a@example.com",
  },
  {
    id: "5eed0000-0000-4000-8000-0000000000a3",
    house: "Test House A",
    displayName: "Kid A",
    role: "kid",
    color: 12,
    email: null,
  },
  {
    id: "5eed0000-0000-4000-8000-0000000000b1",
    house: "Test House B",
    displayName: "Admin B",
    role: "admin",
    color: 2,
    email: "admin.b@example.com",
  },
] as const;

/** Logins without a house (spec 001 AC-1.8; spec 002 creating and joining houses). */
export const SEED_LOGINS_WITHOUT_HOUSE = ["nohouse@example.com", "notallowed@example.com"] as const;

/**
 * Logins on the allowlist of people who may create a house (spec 002,
 * research R1): only the first login without a house. The second one is the
 * "not on the list" case (AC-1.10).
 */
export const SEED_HOUSE_CREATORS = ["nohouse@example.com"] as const;

export type SeedSettings = {
  homiEnv: string;
  supabaseUrl: string;
  serviceRoleKey: string;
  databaseUrl: string;
  testUserPassword: string;
};

const REQUIRED = {
  homiEnv: "HOMI_ENV",
  supabaseUrl: "NEXT_PUBLIC_SUPABASE_URL",
  serviceRoleKey: "SUPABASE_SERVICE_ROLE_KEY",
  databaseUrl: "DATABASE_URL",
  testUserPassword: "TEST_USER_PASSWORD",
} as const;

/** The seed's settings from the environment. Refuses production; names anything missing. */
export function seedSettings(env: Record<string, string | undefined>): SeedSettings {
  if (env.HOMI_ENV === "production") {
    throw new Error("The seed refuses to run in production: test users must never exist there.");
  }
  const missing = Object.values(REQUIRED).filter((name) => !env[name]);
  if (missing.length > 0) {
    throw new Error(
      `The seed needs these settings: ${missing.join(", ")}. Locally, run: npm run setup:local`,
    );
  }
  if ((env.TEST_USER_PASSWORD ?? "").length < 12) {
    throw new Error("TEST_USER_PASSWORD must be at least 12 characters.");
  }
  return Object.fromEntries(
    Object.entries(REQUIRED).map(([key, name]) => [key, env[name] as string]),
  ) as SeedSettings;
}

type AuthUser = { id: string; email?: string };

/** Calls Supabase's sign-in service as an administrator (service role key). */
async function authAdmin(
  settings: SeedSettings,
  method: "GET" | "POST" | "PUT",
  path: string,
  body?: unknown,
): Promise<unknown> {
  const response = await fetch(`${settings.supabaseUrl}/auth/v1/admin/${path}`, {
    method,
    headers: {
      apikey: settings.serviceRoleKey,
      Authorization: `Bearer ${settings.serviceRoleKey}`,
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    // The response may echo what was sent; report only the status.
    throw new Error(
      `Supabase sign-in service refused ${method} ${path} (HTTP ${response.status}).`,
    );
  }
  return response.json();
}

/** Makes sure each login exists with the test password and a confirmed email. Returns email → user id. */
async function ensureLogins(
  settings: SeedSettings,
  emails: string[],
): Promise<Map<string, string>> {
  const listed = (await authAdmin(settings, "GET", "users?page=1&per_page=1000")) as {
    users: AuthUser[];
  };
  const existing = new Map(listed.users.map((user) => [user.email ?? "", user.id]));
  const ids = new Map<string, string>();
  for (const email of emails) {
    const attributes = { password: settings.testUserPassword, email_confirm: true };
    const id = existing.get(email);
    if (id) {
      await authAdmin(settings, "PUT", `users/${id}`, attributes);
      ids.set(email, id);
    } else {
      const created = (await authAdmin(settings, "POST", "users", {
        email,
        ...attributes,
      })) as AuthUser;
      ids.set(email, created.id);
    }
  }
  return ids;
}

/**
 * Undoes where manual testing took the seeded logins, so the documented
 * members can be put back (a login has at most one active member):
 *
 * - a house someone made while testing, whose people with a login are all
 *   seeded logins (for example the one Newcomer created), is deleted the way
 *   an admin deletes it, which also removes its members;
 * - any other active membership of a seeded login that isn't its documented
 *   one (Adult A after leaving and joining again, Not allowed after joining
 *   Test House A) ends as "left".
 *
 * Houses with someone else's login in them stay; only the seeded logins leave.
 */
async function putLoginsBack(tx: postgres.TransactionSql, loginIds: string[]): Promise<void> {
  const seedHouseIds = SEED_HOUSES.map((house) => house.id);
  const seedMemberIds = SEED_MEMBERS.map((member) => member.id);
  await tx`
    update identity.houses h set deleted_at = now()
    where h.deleted_at is null
      and h.id <> all(${seedHouseIds}::uuid[])
      and exists (
        select 1 from identity.members m
        where m.house_id = h.id and m.removed_at is null and m.deleted_at is null
          and m.user_id = any(${loginIds}::uuid[]))
      and not exists (
        select 1 from identity.members m
        where m.house_id = h.id and m.removed_at is null and m.deleted_at is null
          and m.user_id is not null and m.user_id <> all(${loginIds}::uuid[]))`;
  await tx`
    update identity.members set removed_at = now(), removed_reason = 'left'
    where removed_at is null and deleted_at is null
      and user_id = any(${loginIds}::uuid[])
      and id <> all(${seedMemberIds}::uuid[])`;
}

/** Runs the whole seed. */
export async function seed(settings: SeedSettings): Promise<void> {
  const emails = [
    ...SEED_MEMBERS.flatMap((member) => (member.email ? [member.email] : [])),
    ...SEED_LOGINS_WITHOUT_HOUSE,
  ];
  const userIds = await ensureLogins(settings, emails);

  const sql = postgres(settings.databaseUrl, { max: 1, prepare: false, onnotice: () => {} });
  let documentFiles: SeedFile[] = [];
  try {
    await sql.begin(async (tx) => {
      await putLoginsBack(tx, [...userIds.values()]);
      for (const house of SEED_HOUSES) {
        await tx`
          insert into identity.houses (id, name) values (${house.id}, ${house.name})
          on conflict (id) do update set name = excluded.name, deleted_at = null`;
      }
      for (const member of SEED_MEMBERS) {
        const houseId = SEED_HOUSES.find((house) => house.name === member.house)?.id;
        const userId = member.email ? (userIds.get(member.email) ?? null) : null;
        await tx`
          insert into identity.members (id, house_id, user_id, display_name, color, role)
          values (${member.id}, ${houseId ?? null}, ${userId}, ${member.displayName}, ${member.color}, ${member.role})
          on conflict (id) do update set
            house_id = excluded.house_id, user_id = excluded.user_id,
            display_name = excluded.display_name, color = excluded.color, role = excluded.role,
            removed_at = null, deleted_at = null`;
      }
      for (const email of SEED_HOUSE_CREATORS) {
        await tx`insert into platform.house_creators (email) values (${email}) on conflict do nothing`;
      }
      // Spec 003: the default money categories (once per house; research R11).
      for (const house of SEED_HOUSES) {
        await tx`select finance.add_default_categories(${house.id}::uuid)`;
      }
      // Spec 005: the Supermarket list and its first trip, with the house's
      // Supermarket category. The houses are created after the migrations run,
      // so migration 0014's step for existing houses doesn't reach them.
      for (const house of SEED_HOUSES) {
        await tx`
          select shopping.add_main_list(${house.id}::uuid, (
            select id from finance.categories
            where house_id = ${house.id} and default_key = 'supermarket' and deleted_at is null))`;
      }
      // Spec 003: a month of example money for House A (research R16); House B stays empty.
      const memberId = (name: string) => SEED_MEMBERS.find((m) => m.displayName === name)!.id;
      await seedMoney(tx, SEED_HOUSES[0].id, {
        adminId: memberId("Admin A"),
        adultId: memberId("Adult A"),
        kidId: memberId("Kid A"),
      });
      // Spec 005: example lists and trips for House A (research R14); House B keeps only Supermarket.
      await seedShopping(tx, SEED_HOUSES[0].id, {
        adminId: memberId("Admin A"),
        adultId: memberId("Adult A"),
      });
      // Spec 009: budgets, bills due soon and a year of history for House A (research R12),
      // after shopping, whose stores it uses; House B stays empty.
      await seedBudgets(tx, SEED_HOUSES[0].id, {
        adminId: memberId("Admin A"),
        adultId: memberId("Adult A"),
      });
      // Spec 007: example tasks, appointments, events and a repeating task for House A (research R12).
      await seedTasks(tx, SEED_HOUSES[0].id, {
        adminId: memberId("Admin A"),
        adultId: memberId("Adult A"),
        kidId: memberId("Kid A"),
      });
      // Spec 008: example notifications and quiet hours for House A; House B gets none.
      await seedNotifications(tx, SEED_HOUSES[0].id, {
        adminId: memberId("Admin A"),
        adultId: memberId("Adult A"),
      });
      // Spec 010: documents in every state for House A and one for House B
      // (research R13), after the bills, whose car insurance one links to.
      documentFiles = await seedDocuments(
        tx,
        { a: SEED_HOUSES[0].id, b: SEED_HOUSES[1].id },
        { adminId: memberId("Admin A"), adultId: memberId("Adult A"), kidId: memberId("Kid A") },
      );
    });
  } finally {
    await sql.end();
  }
  // Spec 010: the documents' two files, once their rows are saved.
  await storeSeedFiles(settings, documentFiles);
}

async function main(): Promise<void> {
  const settings = seedSettings(process.env);
  await seed(settings);
  console.log("Seeded the test houses and logins:");
  for (const member of SEED_MEMBERS) {
    console.log(
      `  ${member.house} · ${member.displayName} (${member.role}) · ${member.email ?? "no login"}`,
    );
  }
  for (const email of SEED_LOGINS_WITHOUT_HOUSE) {
    const creator = (SEED_HOUSE_CREATORS as readonly string[]).includes(email);
    console.log(`  no house · ${email}${creator ? " (may create a house)" : ""}`);
  }
  console.log("Password: the TEST_USER_PASSWORD setting (in .env.local locally).");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
