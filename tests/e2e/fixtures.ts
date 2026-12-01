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

import { test as base } from "@playwright/test";
import postgres from "postgres";

import { SEED_HOUSES } from "../../scripts/seed.ts";

import { isHebrew } from "./helpers";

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

/** `test` with a `member`: a throwaway member in the project's language, removed afterwards. */
export const test = base.extend<{ member: E2eMember }>({
  member: async ({}, provide, testInfo) => {
    const member = await createMember(isHebrew(testInfo.project.use.locale) ? "he" : "en");
    await provide(member);
    await removeMember(member);
  },
});

export { expect } from "@playwright/test";
