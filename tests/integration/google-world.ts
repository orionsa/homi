import { createHash, randomBytes } from "node:crypto";

import { sql } from "kysely";

import { withUserTransaction, type SignedInUser } from "@/lib/db/transaction";
import type { Month } from "@/lib/months";
import { createExpense } from "@/modules/finance";
import {
  connectDrive,
  getExportScreen,
  googleSettings,
  httpGoogleClient,
  runExport,
  startExport,
  type GoogleClient,
} from "@/modules/google";

import { startFakeGoogle, type FakeTab } from "../fakes/google-server";
import type { Fixtures, TestMember } from "./fixtures";

/**
 * What the export's integration tests share (spec 011): a fake Google of
 * their own, the real client pointed at it, and houses connected to it.
 */

export type MoneyMember = TestMember & { categories: Record<string, string> };
export type GoogleWorld = Awaited<ReturnType<typeof startGoogleWorld>>;

export async function startGoogleWorld(fixtures: Fixtures) {
  const fake = await startFakeGoogle();
  const key = randomBytes(32);
  const settings = googleSettings({
    GOOGLE_DRIVE_CLIENT_ID: "fake-client",
    GOOGLE_DRIVE_CLIENT_SECRET: "fake-client-secret",
    GOOGLE_TOKEN_KEY: key.toString("base64"),
    GOOGLE_ACCOUNTS_URL: fake.url,
    GOOGLE_API_URL: fake.url,
  })!;
  const client: GoogleClient = httpGoogleClient(settings, { waitsMs: [5, 10] });

  const as = <R>(user: SignedInUser, step: Parameters<typeof withUserTransaction<R>>[1]) =>
    withUserTransaction(user, step, fixtures.db);
  const start = (user: SignedInUser) => as(user, startExport);
  const finish = (runId: string, user: SignedInUser, by = client) =>
    runExport(fixtures.db, runId, user, by, key);

  /** The Google account `connect` gives this member. */
  const accountOf = (member: TestMember, name = "drive") =>
    `${name}-${member.memberId}@example.com`;

  /** Connects `member` to a Google account of their own at the fake. */
  async function connect(member: TestMember, name?: string): Promise<void> {
    const email = accountOf(member, name);
    const verifier = randomBytes(32).toString("base64url");
    const redirectUri = "http://localhost:3000/google/callback";
    const code = fake.issueCode({
      email,
      redirectUri,
      challenge: createHash("sha256").update(verifier).digest("base64url"),
    });
    const { refreshToken } = await client.exchangeCode(code, verifier, redirectUri);
    await as(member.user, (tx) => connectDrive(tx, { email, refreshToken }, key));
  }

  const spend = (
    member: MoneyMember,
    month: Month,
    { amount = 1000, description = "Something" } = {},
  ) =>
    as(member.user, (tx) =>
      createExpense(tx, {
        amount,
        categoryId: member.categories.car!,
        paidOn: `${month}-01`,
        description,
      }),
    );

  return {
    fake,
    key,
    settings,
    client,
    as,
    start,
    finish,
    accountOf,
    connect,
    spend,
    exportNow: async (user: SignedInUser) => finish(await start(user), user),
    screenOf: (user: SignedInUser) => as(user, (tx) => getExportScreen(tx, settings)),
    /** A house of one adult with an expense in `month`, connected. */
    houseWithMoney: async (name: string, month: Month): Promise<MoneyMember> => {
      const member = await fixtures.moneyHouse(name);
      await spend(member, month);
      await connect(member);
      return member;
    },
    runsOf: async (member: TestMember) =>
      (
        await sql<{ result: string; error_code: string | null; months: number | null }>`
          select result, error_code, months from google.export_runs
          where member_id = ${member.memberId} order by started_at`.execute(fixtures.db)
      ).rows,
    filesOf: (member: TestMember) =>
      [...fake.spreadsheets.values()].filter((file) => file.owner.includes(member.memberId)),
  };
}

/** A tab's cells as plain values: text, a number, or null. */
export const valuesOf = (tab: FakeTab) =>
  tab.rows.map((row) =>
    row.map(({ userEnteredValue: value }) =>
      value ? ("stringValue" in value ? value.stringValue : value.numberValue) : null,
    ),
  );
