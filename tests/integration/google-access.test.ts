import { randomBytes } from "node:crypto";

import { sql } from "kysely";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { SignedInUser } from "@/lib/db/transaction";
import { monthOf, todayIn } from "@/lib/months";
import * as google from "@/modules/google";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";
import { night, startGoogleWorld, type GoogleWorld, type MoneyMember } from "./google-world";

/**
 * Spec 011, T017 (AC-6.1, AC-6.6): the sweep. Every google function, called
 * by someone who isn't an active adult of the house, refuses or answers
 * nothing of the house's, and writes nothing anywhere; and nobody but the
 * adult can use the stored access, which appears in no answer, log or audit
 * entry. The tables' own isolation is in isolation.test.ts and
 * supabase/tests/google.test.sql, the two Google addresses are in
 * google-connect.test.ts, and the screens in tests/e2e/export.spec.ts.
 */

const fixtures = new Fixtures();
const T = monthOf(todayIn("Asia/Jerusalem"));
let world: GoogleWorld;
let dana: MoneyMember;
let outsider: MoneyMember;
let removed: TestMember;
let houseless: SignedInUser;
const printed: string[] = [];

/** The refusal's code, or what it answered when it wasn't refused. */
async function outcome(step: Promise<unknown>): Promise<string> {
  try {
    return `answered ${JSON.stringify(await step)}`;
  } catch (error) {
    return (error as { code?: string }).code ?? `threw ${String(error)}`;
  }
}

/** Everything Homi and Google hold about someone. */
async function stateOf(member: TestMember): Promise<string> {
  const { rows } = await sql`
    select to_jsonb(c) as row from google.drive_connections c where c.member_id = ${member.memberId}
    union all
    select to_jsonb(t) from google.drive_tokens t
      join google.drive_connections c on c.id = t.connection_id where c.member_id = ${member.memberId}
    union all select to_jsonb(s) from google.spreadsheets s where s.member_id = ${member.memberId}
    union all select to_jsonb(r) from google.export_runs r where r.member_id = ${member.memberId}
    order by 1`.execute(fixtures.db);
  return JSON.stringify([rows, world.filesOf(member)]);
}

beforeAll(async () => {
  requireSupabaseApi();
  world = await startGoogleWorld(fixtures);
  dana = await world.keptHouse("Google sweep house", T);
  outsider = await fixtures.moneyHouse("Google sweep other house");
  removed = await fixtures.removedMemberWithLogin(dana.houseId, "Google sweep former");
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

describe("google access", () => {
  it("011 AC-6.1 nobody outside the house's adults can open, start or refresh an export", async () => {
    const before = await stateOf(dana);
    const runId = await world.start(dana.user);
    const going = await stateOf(dana);
    const grant = { email: "someone@example.com", refreshToken: "made-up" };
    const { as, key } = world;

    for (const [who, user] of [
      ["a removed member", removed.user],
      ["a login without a house", houseless],
    ] as const) {
      const tried = {
        getExportScreen: await outcome(world.screenOf(user)),
        getCalendarScreen: await outcome(as(user, google.getCalendarScreen)),
        startExport: await outcome(world.start(user)),
        connectDrive: await outcome(as(user, (tx) => google.connectDrive(tx, grant, key))),
        connectCalendar: await outcome(as(user, (tx) => google.connectCalendar(tx, grant, key))),
        setKeepUpToDate: await outcome(as(user, (tx) => google.setKeepUpToDate(tx, false))),
        disconnectDrive: await outcome(as(user, google.disconnectDrive)),
        releaseMember: await outcome(as(user, (tx) => google.releaseMember(tx, dana.memberId))),
      };
      expect(tried, who).toEqual(
        Object.fromEntries(Object.keys(tried).map((name) => [name, "not_allowed"])),
      );
    }

    // A member of another house has a screen of their own, with nothing of this house's.
    const own = JSON.stringify(await world.screenOf(outsider.user));
    for (const { id } of world.filesOf(dana)) expect(own).not.toContain(id);
    expect(own).not.toContain(world.accountOf(dana));
    expect(JSON.parse(own)).toMatchObject({ connected: null, latest: null, running: false });
    expect(await outcome(world.start(outsider.user))).toBe("not_connected");
    expect(await outcome(world.keep(outsider, false))).toBe("not_connected");
    expect(await outcome(as(outsider.user, (tx) => google.releaseMember(tx, dana.memberId)))).toBe(
      "not_allowed",
    );
    await as(outsider.user, google.disconnectDrive);

    // Knowing the id of Dana's export doesn't let anyone run it.
    world.fake.calls.length = 0;
    for (const user of [outsider.user, removed.user, houseless]) await world.finish(runId, user);
    expect(world.fake.calls).toEqual([]);
    // Nor can anyone signed in erase her records.
    for (const user of [outsider.user, removed.user, houseless]) {
      expect(await outcome(as(user, (tx) => google.eraseMember(tx, dana.memberId)))).toBe("42501");
    }
    expect(await stateOf(dana)).toBe(going);
    expect(going).not.toBe(before);

    // Her own export is still hers to finish.
    await world.finish(runId, dana.user);
    expect(await world.screenOf(dana.user)).toMatchObject({ lastExport: "ok", running: false });
    await world.keep(dana, true);
  });

  it("011 AC-6.1 a kid profile can't export: it has no login, and its row refuses one", async () => {
    const kid = await fixtures.kidIn(dana.houseId, "Google sweep kid");
    const login = await fixtures.loginWithoutHouse();
    const linked = sql`
      update identity.members set user_id = ${login.id} where id = ${kid}`.execute(fixtures.db);
    expect(await outcome(linked)).toBe("23514");
  });

  it("every function the module exports is in this sweep, or can't reach anyone's data", () => {
    const swept = [
      "connectCalendar",
      "connectDrive",
      "disconnectCalendar",
      "disconnectDrive",
      "eraseMember",
      "getCalendarScreen",
      "getExportScreen",
      "releaseHouse",
      "releaseMember",
      "runExport",
      "setKeepUpToDate",
      "startExport",
    ];
    // Only the service role finds what's due (google-refresh.test.ts,
    // google-calendar-sync.test.ts, google-calendar-remove.test.ts).
    const job = ["refreshDue", "removeCalendars", "syncCalendars"];
    // Without the database: addresses, settings, Google's client, rules and errors.
    const without = [
      "chooseSpreadsheetAddress",
      "consentAddress",
      "fromDatabaseError",
      "GoogleCallError",
      "GoogleError",
      "googleSettings",
      "httpGoogleClient",
      "isFixedTestHost",
      "isGoogleError",
      "isProjectPreview",
      "openVisit",
      "purposeOf",
      "readState",
      "sameValue",
      "sealVisit",
      "sheetReader",
      "signState",
      "TabTooBigError",
    ];
    const functions = Object.entries(google)
      .filter(([, value]) => typeof value === "function")
      .map(([name]) => name);
    expect(functions.filter((name) => ![...swept, ...job, ...without].includes(name))).toEqual([]);
    for (const name of [...swept, ...job]) expect(functions).toContain(name);
  });

  it("011 AC-6.6 the stored access appears in no answer, log or audit entry, and no other member can use it", async () => {
    // A full run of someone new, with a housemate beside them: connecting,
    // exporting, a night that works, one that fails, and lost access.
    const member = await world.houseWithMoney("Secret sweep house", T);
    const housemate = await fixtures.memberWithLogin(member.houseId, "admin", "The housemate");
    const answers: unknown[] = [];
    const look = async () =>
      answers.push(await world.screenOf(member.user), await world.screenOf(housemate.user));

    // What must never show: Google's lasting token, the one-hour tokens and the sealed value.
    const secrets: string[] = [world.settings.clientSecret, world.key.toString("base64")];
    const sealed = await sql<{ secret: Buffer }>`
      select t.secret from google.drive_tokens t
      join google.drive_connections c on c.id = t.connection_id
      where c.member_id = ${member.memberId}`.execute(fixtures.db);
    for (const encoding of ["hex", "base64", "base64url"] as const) {
      secrets.push(sealed.rows[0]!.secret.toString(encoding));
    }
    const watching: google.GoogleClient = {
      ...world.client,
      accessToken: async (lasting) => {
        const access = await world.client.accessToken(lasting);
        secrets.push(lasting, access);
        return access;
      },
    };

    await look();
    await world.finish(await world.start(member.user), member.user, watching);
    await world.keep(member, true);
    await look();
    await world.runJob(night(1), [member], { client: watching });
    world.fake.setAccountMode(world.accountOf(member), "failing");
    await world.runJob(night(2), [member], { client: watching });
    world.fake.setAccountMode(world.accountOf(member), "ok");
    await look();

    // The housemate can't use it: not with the member's own export, nor with
    // the stored value moved over to a connection of theirs.
    const runId = await world.start(member.user);
    world.fake.calls.length = 0;
    await world.finish(runId, housemate.user, watching);
    expect(world.fake.calls).toEqual([]);
    await world.finish(runId, member.user, watching);
    await world.connect(housemate, "housemate");
    await sql`
      update google.drive_tokens set secret = ${sealed.rows[0]!.secret}
      where connection_id = (select id from google.drive_connections
                             where member_id = ${housemate.memberId})`.execute(fixtures.db);
    world.fake.calls.length = 0;
    await world.finish(await world.start(housemate.user), housemate.user, watching);
    expect(world.fake.calls).toEqual([]);

    world.fake.withdraw(world.accountOf(member));
    await world.keep(member, true);
    await world.runJob(night(3), [member], { client: world.client });
    await look();

    const audit = await sql<{ entry: string }>`
      select to_jsonb(a)::text as entry from platform.audit_log a
      where a.house_id = ${member.houseId}`.execute(fixtures.db);
    const notifications = await sql<{ entry: string }>`
      select to_jsonb(q)::text as entry from notifications.queue q
      where q.house_id = ${member.houseId}`.execute(fixtures.db);
    const everything = {
      answers: JSON.stringify(answers),
      log: printed.join("\n"),
      audit: audit.rows.map(({ entry }) => entry).join("\n"),
      notifications: notifications.rows.map(({ entry }) => entry).join("\n"),
    };
    // The run did leave traces to search.
    expect(everything.log).toContain("backend_error");
    expect(everything.audit).toContain("[secret]");
    expect(everything.notifications).toContain("sheets_export_failed");
    expect(new Set(secrets).size).toBeGreaterThanOrEqual(7);
    for (const [where, text] of Object.entries(everything)) {
      for (const secret of secrets) expect(text.includes(secret), where).toBe(false);
      expect(text, where).not.toMatch(/fake-(refresh|access|code)-/);
    }
    // Nor does the log name anyone.
    expect(everything.log).not.toContain(world.accountOf(member));
  });

  it("011 AC-6.6 a stored value opens only with this server's key", async () => {
    const member = await world.houseWithMoney("Other key house", T);
    world.fake.calls.length = 0;
    await google.runExport(
      fixtures.db,
      await world.start(member.user),
      member.user,
      world.client,
      randomBytes(32),
    );
    expect(world.fake.calls).toEqual([]);
  });
});
