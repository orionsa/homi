import { createHash, randomBytes } from "node:crypto";

import { sql } from "kysely";

import { withUserTransaction, type SignedInUser } from "@/lib/db/transaction";
import { todayIn, type Day, type Month } from "@/lib/months";
import { zonedMoment } from "@/lib/zoned-time";
import { createExpense } from "@/modules/finance";
import {
  connectDrive,
  getExportScreen,
  googleSettings,
  httpGoogleClient,
  refreshDue,
  runExport,
  setKeepUpToDate,
  startExport,
  type GoogleClient,
  type RefreshOptions,
} from "@/modules/google";

import { startFakeGoogle, type FakeTab } from "../fakes/google-server";
import type { Fixtures, TestMember } from "./fixtures";

/**
 * What the export's integration tests share (spec 011): a fake Google of
 * their own, the real client pointed at it, and houses connected to it.
 */

export type MoneyMember = TestMember & { categories: Record<string, string> };
export type GoogleWorld = Awaited<ReturnType<typeof startGoogleWorld>>;

export const addDays = (day: Day, count: number): Day =>
  new Date(Date.parse(`${day}T00:00:00Z`) + count * 86_400_000).toISOString().slice(0, 10);
/** 03:45 in the house, some nights from now: when the job first finds a spreadsheet due. */
export const night = (count: number, time = "03:45") =>
  zonedMoment(addDays(todayIn("Asia/Jerusalem"), count), time, "Asia/Jerusalem");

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

  /** A house of one adult with an expense in `month`, connected. */
  const houseWithMoney = async (name: string, month: Month): Promise<MoneyMember> => {
    const member = await fixtures.moneyHouse(name);
    await spend(member, month);
    await connect(member);
    return member;
  };
  const exportNow = async (user: SignedInUser) => finish(await start(user), user);
  const keep = (member: TestMember, on: boolean) =>
    as(member.user, (tx) => setKeepUpToDate(tx, on));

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
    exportNow,
    screenOf: (user: SignedInUser) => as(user, (tx) => getExportScreen(tx, settings)),
    houseWithMoney,
    keep,
    /** The same, in English, with an exported spreadsheet that's kept up to date. */
    keptHouse: async (name: string, month: Month): Promise<MoneyMember> => {
      const member = await houseWithMoney(name, month);
      await sql`update identity.members set language = 'en' where id = ${member.memberId}`.execute(
        fixtures.db,
      );
      await exportNow(member.user);
      await keep(member, true);
      return member;
    },
    /** One run of the nightly job, looking only at these members' houses. */
    runJob: (
      at: Date | (() => Date),
      members: TestMember[],
      options: Partial<RefreshOptions> = {},
    ) =>
      refreshDue(fixtures.db, {
        client,
        tokenKey: key,
        clock: typeof at === "function" ? at : () => at,
        houses: members.map((member) => member.houseId),
        ...options,
      }),
    refreshesOf: async (member: TestMember) =>
      (
        await sql<{ result: string; error_code: string | null; months: number | null }>`
          select result, error_code, months from google.export_runs
          where member_id = ${member.memberId} and kind = 'refresh' order by started_at`.execute(
          fixtures.db,
        )
      ).rows,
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
