import { sql } from "kysely";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { SignedInUser, Transaction } from "@/lib/db/transaction";
import { withUserTransaction } from "@/lib/db/transaction";
import * as google from "@/modules/google";
import { listMine } from "@/modules/notifications";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";
import { startCalendarWorld, type CalendarWorld } from "./google-calendar-world";

/**
 * Spec 013, T014 (AC-6.6, AC-6.7): the sweep. Every calendar function, called
 * by someone who isn't an active adult of the house, refuses and writes
 * nothing anywhere; and the stored access appears in no answer, log,
 * notification or audit entry. That no exported function is left out is
 * checked in google-access.test.ts. The tables' own isolation is in
 * isolation.test.ts and supabase/tests/google_calendar.test.sql, the two
 * Google addresses in google-calendar-connect.test.ts.
 */

const fixtures = new Fixtures();
let world: CalendarWorld;
let dana: TestMember;
let outsider: TestMember;
let removed: TestMember;
let houseless: SignedInUser;
const printed: string[] = [];

beforeAll(async () => {
  requireSupabaseApi();
  world = await startCalendarWorld(fixtures);
  dana = await world.connectedAdult("Calendar sweep house");
  await world.appointment(dana);
  await world.sync(dana);
  outsider = await fixtures.houseWithMember("Calendar sweep other house");
  removed = await fixtures.removedMemberWithLogin(dana.houseId, "Calendar sweep former");
  houseless = await fixtures.loginWithoutHouse();
});
afterAll(async () => {
  await world.fake.close();
  await fixtures.cleanUp();
});
beforeEach(() => {
  printed.length = 0;
  for (const level of ["log", "info", "warn", "error"] as const) {
    vi.spyOn(console, level).mockImplementation((...values) => {
      printed.push(values.map(String).join(" "));
    });
  }
});

/** The refusal's code, or what it answered when it wasn't refused. */
async function outcome(step: Promise<unknown>): Promise<string> {
  try {
    return `answered ${JSON.stringify(await step)}`;
  } catch (error) {
    return (error as { code?: string }).code ?? `threw ${String(error)}`;
  }
}
const as = <T>(user: SignedInUser, step: (tx: Transaction) => Promise<T>) =>
  withUserTransaction(user, step, fixtures.db);

/** Everything Homi and Google hold about someone's calendar. */
async function stateOf(member: TestMember): Promise<string> {
  const { rows } = await sql`
    select to_jsonb(c) as row from google.calendar_connections c where c.member_id = ${member.memberId}
    union all
    select to_jsonb(t) from google.calendar_tokens t
      join google.calendar_connections c on c.id = t.connection_id
      where c.member_id = ${member.memberId}
    union all select to_jsonb(e) from google.calendar_entries e where e.member_id = ${member.memberId}
    order by 1`.execute(fixtures.db);
  return JSON.stringify([rows, world.entriesOf(member)]);
}

describe("who can reach a calendar connection", () => {
  it("013 AC-6.6 an outsider, a removed member or a login without a house can't reach a connection or make Homi sync to it", async () => {
    const before = await stateOf(dana);
    world.fake.calls.length = 0;
    const grant = { email: "someone@example.com", refreshToken: "made-up" };
    for (const [who, user] of [
      ["a removed member", removed.user],
      ["a login without a house", houseless],
    ] as const) {
      const tried = {
        getCalendarScreen: await outcome(as(user, google.getCalendarScreen)),
        connectCalendar: await outcome(
          as(user, (tx) => google.connectCalendar(tx, grant, world.key)),
        ),
        disconnectCalendar: await outcome(as(user, google.disconnectCalendar)),
        releaseMember: await outcome(as(user, (tx) => google.releaseMember(tx, dana.memberId))),
        releaseHouse: await outcome(as(user, google.releaseHouse)),
      };
      expect(tried, who).toEqual(
        Object.fromEntries(Object.keys(tried).map((name) => [name, "not_allowed"])),
      );
    }

    // A member of another house sees and changes their own only.
    expect(await world.as(outsider, google.getCalendarScreen)).toEqual({
      connected: null,
      stopped: null,
      removal: null,
    });
    await world.as(outsider, google.disconnectCalendar);
    expect(await outcome(world.as(outsider, (tx) => google.releaseMember(tx, dana.memberId)))).toBe(
      "not_allowed",
    );
    // What runs after a change in their own house doesn't touch hers.
    await world.sync(outsider);
    await world.remove(outsider);

    for (const user of [outsider.user, removed.user, houseless]) {
      expect(await outcome(as(user, (tx) => google.eraseMember(tx, dana.memberId)))).toBe("42501");
    }
    expect(world.fake.calls).toEqual([]);
    expect(await stateOf(dana)).toBe(before);
  });

  it("013 AC-6.6 a housemate, admin or not, can't see or stop another adult's, except by removing them", async () => {
    const housemate = await fixtures.memberWithLogin(dana.houseId, "admin", "The housemate");
    const before = await stateOf(dana);
    expect(await world.as(housemate, google.getCalendarScreen)).toMatchObject({ connected: null });
    await world.as(housemate, google.disconnectCalendar);
    expect(await stateOf(dana)).toBe(before);
  });

  it("013 AC-6.6 a kid profile can't connect: it has no login, and its row refuses one", async () => {
    const kid = await fixtures.kidIn(dana.houseId, "Calendar sweep kid");
    const login = await fixtures.loginWithoutHouse();
    const linked = sql`
      update identity.members set user_id = ${login.id} where id = ${kid}`.execute(fixtures.db);
    await expect(linked).rejects.toMatchObject({ code: "23514" });
  });
});

describe("the stored access", () => {
  it("013 AC-6.7 the stored access appears in no answer, log, notification or audit entry, and no other member can use it", async () => {
    // A whole life of someone new, with a housemate beside them.
    const member = await fixtures.houseWithMember("Calendar secrets house");
    const housemate = await fixtures.memberWithLogin(member.houseId, "admin", "The housemate");
    const secrets = [world.settings.clientSecret, world.key.toString("base64")];
    const answers: unknown[] = [];
    const look = async () => {
      for (const each of [member, housemate]) {
        answers.push(await world.as(each, google.getCalendarScreen));
        answers.push(await world.as(each, (tx) => listMine(tx)));
      }
    };
    const sealedOf = async (each: TestMember) =>
      (
        await sql<{ secret: Buffer }>`
          select t.secret from google.calendar_tokens t
          join google.calendar_connections c on c.id = t.connection_id
          where c.member_id = ${each.memberId} and t.secret is not null`.execute(fixtures.db)
      ).rows[0]!.secret;
    const client: google.GoogleClient = {
      ...world.client,
      accessToken: async (lasting) => {
        const access = await world.client.accessToken(lasting);
        secrets.push(lasting, access);
        return access;
      },
    };

    await world.connect(member);
    const sealed = await sealedOf(member);
    for (const encoding of ["hex", "base64", "base64url"] as const) {
      secrets.push(sealed.toString(encoding));
    }
    const id = await world.appointment(member);
    await world.sync(member, { client });
    await look();
    world.fake.setAccountMode(world.accountOf(member), "failing");
    await world.change(member, id, { title: "Doctor" });
    await world.sync(member, { client });
    await look();
    world.fake.setAccountMode(world.accountOf(member), "ok");

    // The stored value, moved to the housemate's own connection, doesn't open there.
    await world.connect(housemate);
    await world.appointment(housemate, { title: "Theirs" });
    await sql`
      update google.calendar_tokens set secret = ${sealed}
      where connection_id = (select id from google.calendar_connections
                             where member_id = ${housemate.memberId})`.execute(fixtures.db);
    await world.sync(member, { client });
    expect(await world.connectionOf(housemate)).toMatchObject({
      ended_reason: "access_lost",
      last_error: "token_unreadable",
    });
    expect(world.titlesOf(member)).toEqual(["Doctor"]);

    // Disconnected and removed, then connected again and withdrawn in Google.
    await world.as(member, google.disconnectCalendar);
    await world.remove(member, { google: { client, tokenKey: world.key } });
    await world.connect(member);
    await world.sync(member, { client });
    world.fake.withdraw(world.accountOf(member));
    await world.change(member, id, { title: "Surgeon" });
    await world.sync(member);
    await look();

    const entriesOf = async (table: "platform.audit_log" | "notifications.queue") =>
      (
        await sql<{ entry: string }>`
          select to_jsonb(a)::text as entry from ${sql.table(table)} a
          where a.house_id = ${member.houseId}`.execute(fixtures.db)
      ).rows
        .map(({ entry }) => entry)
        .join("\n");
    const everything = {
      answers: JSON.stringify(answers),
      log: printed.join("\n"),
      audit: await entriesOf("platform.audit_log"),
      notifications: await entriesOf("notifications.queue"),
    };
    // The run did leave traces to search.
    expect(everything.answers).toContain(world.accountOf(member));
    expect(everything.log).toContain("backend_error");
    expect(everything.audit).toContain("[secret]");
    expect(everything.notifications).toContain("calendar_sync_stopped");
    expect(new Set(secrets).size).toBeGreaterThanOrEqual(8);
    for (const [where, text] of Object.entries(everything)) {
      for (const secret of secrets) expect(text.includes(secret), where).toBe(false);
      expect(text, where).not.toMatch(/fake-(refresh|access|code)-/);
    }
    // Nor does the log name anyone, or say what's in a calendar.
    for (const name of [world.accountOf(member), "Dentist", "Doctor", "Surgeon"]) {
      expect(everything.log).not.toContain(name);
    }
  });
});
