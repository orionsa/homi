/**
 * Homi's limit on failed password sign-ins, against the real database
 * (spec 001, T031, AC-7.8, FR-048; decision #44).
 *
 * Uses random emails, so it never affects the seeded logins, and removes
 * its rows afterwards (the app itself never deletes them).
 */
import { randomUUID } from "node:crypto";

import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";

import { createDb, type Database } from "@/lib/db/client";
import { withVisitorTransaction } from "@/lib/db/transaction";
import {
  emailHash,
  FAILURE_LIMIT,
  isSignInBlocked,
  recordFailedSignIn,
  WINDOW_MINUTES,
} from "@/lib/sign-in-limit";

let db: Database;
const hashes: string[] = [];

function newEmail(): string {
  const email = `limit-${randomUUID()}@example.com`;
  hashes.push(emailHash(email));
  return email;
}

beforeAll(() => {
  db = createDb({ connectionString: inject("databaseUrl") });
});

afterAll(async () => {
  await sql`delete from platform.sign_in_failures where email_hash = any(${hashes}::text[])`.execute(
    db,
  );
  await db.destroy();
});

describe("sign-in limit", () => {
  it("AC-7.8 repeated failed sign-ins are rate limited", async () => {
    const email = newEmail();
    for (let failure = 1; failure < FAILURE_LIMIT; failure += 1) {
      await recordFailedSignIn(email, db);
      expect(await isSignInBlocked(email, db), `after ${failure} failures`).toBe(false);
    }
    await recordFailedSignIn(email, db);
    expect(await isSignInBlocked(email, db)).toBe(true);

    // Only that email is refused: another one isn't. The same address typed
    // with capitals or spaces counts as the same email.
    expect(await isSignInBlocked(newEmail(), db)).toBe(false);
    expect(await isSignInBlocked(`  ${email.toUpperCase()} `, db)).toBe(true);
  });

  it(`AC-7.8 failures older than ${WINDOW_MINUTES} minutes no longer count`, async () => {
    const email = newEmail();
    for (let failure = 0; failure < FAILURE_LIMIT; failure += 1) {
      await sql`insert into platform.sign_in_failures (email_hash, failed_at)
        values (${emailHash(email)}, now() - make_interval(mins => ${WINDOW_MINUTES + 1}))`.execute(
        db,
      );
    }
    expect(await isSignInBlocked(email, db)).toBe(false);
    await recordFailedSignIn(email, db);
    expect(await isSignInBlocked(email, db)).toBe(false);
  });

  it("FR-006 only a hash of the email is stored", async () => {
    const email = newEmail();
    await recordFailedSignIn(email, db);
    const { rows } = await sql<{ email_hash: string }>`
      select email_hash from platform.sign_in_failures where email_hash = ${emailHash(email)}`.execute(
      db,
    );
    expect(rows).toEqual([{ email_hash: emailHash(email) }]);
    expect(rows[0]!.email_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(rows[0]!.email_hash).not.toContain("example.com");
  });

  it("FR-050 a signed-out visitor can't read or change the failures, only use the limit", async () => {
    await expect(
      withVisitorTransaction(
        (tx) => sql`select count(*) from platform.sign_in_failures`.execute(tx),
        db,
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      withVisitorTransaction(
        (tx) =>
          sql`insert into platform.sign_in_failures (email_hash) values (${"0".repeat(64)})`.execute(
            tx,
          ),
        db,
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      withVisitorTransaction(
        (tx) => sql`select platform.record_sign_in_failure('not-a-hash')`.execute(tx),
        db,
      ),
    ).rejects.toThrow(/sign_in_failures_email_hash_check/);
  });
});
