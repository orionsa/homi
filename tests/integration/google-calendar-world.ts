import { createHash, randomBytes } from "node:crypto";

import { sql } from "kysely";

import { withUserTransaction, type Transaction } from "@/lib/db/transaction";
import { todayIn, type Day } from "@/lib/months";
import {
  connectCalendar,
  googleSettings,
  httpGoogleClient,
  removeCalendars,
  syncCalendars,
  type GoogleClient,
  type RemoveOptions,
  type SyncOptions,
} from "@/modules/google";
import { addDays, createEvent, createTask, updateEvent, updateTask } from "@/modules/tasks";

import { startFakeGoogle } from "../fakes/google-server";
import type { Fixtures, TestMember } from "./fixtures";

/**
 * What Calendar sync's integration tests share (spec 013): a fake Google of
 * their own, the real client pointed at it, and adults connected to it.
 */

export const ZONE = "Asia/Jerusalem";
export const APP_URL = "https://homi.example";
export const day = (count: number): Day => addDays(todayIn(ZONE), count);

export type CalendarWorld = Awaited<ReturnType<typeof startCalendarWorld>>;

type ConnectionRow = {
  id: string;
  google_email: string;
  calendar_id: string | null;
  last_synced_at: Date | null;
  synced_fingerprint: string | null;
  failing_since: Date | null;
  told_at: Date | null;
  last_error: string | null;
  claimed_until: Date | null;
  ended_reason: string | null;
  removal: string | null;
  has_token: boolean;
};

export async function startCalendarWorld(fixtures: Fixtures) {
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

  const as = <T>(member: TestMember, step: (tx: Transaction) => Promise<T>) =>
    withUserTransaction(member.user, step, fixtures.db);

  /** The Google account `connect` gives this member. */
  const accountOf = (member: TestMember, name = "calendar") =>
    `${name}-${member.memberId}@example.com`;

  /** Connects `member` to a Google account of their own at the fake. Nothing is synced yet. */
  async function connect(member: TestMember, name?: string): Promise<void> {
    const email = accountOf(member, name);
    const verifier = randomBytes(32).toString("base64url");
    const redirectUri = "http://localhost:3000/google/callback";
    const code = fake.issueCode({
      email,
      redirectUri,
      challenge: createHash("sha256").update(verifier).digest("base64url"),
      files: false,
      calendar: true,
    });
    const { refreshToken } = await client.exchangeCode(code, verifier, redirectUri, "calendar");
    await as(member, (tx) => connectCalendar(tx, { email, refreshToken }, key));
  }

  /** What runs after a change in this member's house. */
  const sync = (member: TestMember, options: Partial<SyncOptions> = {}) =>
    syncCalendars(fixtures.db, {
      client,
      tokenKey: key,
      appUrl: APP_URL,
      houseId: member.houseId,
      ...options,
    });

  /** What runs after someone stops or leaves, for this member's house. */
  const remove = (member: TestMember, options: Partial<RemoveOptions> = {}) =>
    removeCalendars(fixtures.db, {
      google: { client, tokenKey: key },
      houses: [member.houseId],
      ...options,
    });

  /** The member's connections, the newest first. */
  const connectionsOf = async (member: TestMember) =>
    (
      await sql<ConnectionRow>`
        select c.*, t.secret is not null as has_token
        from google.calendar_connections c
        join google.calendar_tokens t on t.connection_id = c.id
        where c.member_id = ${member.memberId}
        order by c.connected_at desc`.execute(fixtures.db)
    ).rows;

  const calendarsOf = (member: TestMember, name?: string) =>
    [...fake.calendars.values()].filter((each) => each.owner === accountOf(member, name));
  /** The entries in the member's one calendar that Google shows, by title. */
  const entriesOf = (member: TestMember, name?: string) =>
    calendarsOf(member, name)
      .flatMap((calendar) => [...calendar.entries.values()])
      .filter((entry) => entry.status === "confirmed")
      .sort((a, b) => (a.summary < b.summary ? -1 : 1));

  const appointment = (member: TestMember, fields: Record<string, unknown> = {}) =>
    as(member, (tx) =>
      createTask(tx, {
        type: "appointment",
        title: "Dentist",
        date: day(3),
        startTime: "16:00",
        assigneeId: member.memberId,
        ...fields,
      } as never),
    );
  const event = (member: TestMember, fields: Record<string, unknown> = {}) =>
    as(member, (tx) =>
      createEvent(tx, {
        title: "Holiday",
        kind: "all_day",
        date: day(5),
        participants: [member.memberId],
        ...fields,
      } as never),
    );

  return {
    fake,
    key,
    settings,
    client,
    as,
    accountOf,
    connect,
    sync,
    remove,
    connectionsOf,
    connectionOf: async (member: TestMember) => (await connectionsOf(member))[0]!,
    calendarsOf,
    entriesOf,
    titlesOf: (member: TestMember) => entriesOf(member).map((entry) => entry.summary),
    appointment,
    event,
    change: (member: TestMember, id: string, fields: Record<string, unknown>) =>
      as(member, (tx) => updateTask(tx, id, fields as never)),
    changeEvent: (member: TestMember, id: string, fields: Record<string, unknown>) =>
      as(member, (tx) =>
        updateEvent(tx, id, {
          title: "Holiday",
          kind: "all_day",
          date: day(5),
          participants: [member.memberId],
          ...fields,
        } as never),
      ),
    /** An adult of a house of their own, connected. */
    connectedAdult: async (name: string): Promise<TestMember> => {
      const member = await fixtures.houseWithMember(name);
      await connect(member);
      return member;
    },
  };
}
