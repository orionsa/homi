import { randomBytes } from "node:crypto";

import { sql } from "kysely";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { disconnectCalendar, getCalendarScreen, GoogleCallError } from "@/modules/google";
import { listMine } from "@/modules/notifications";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";
import { startCalendarWorld, type CalendarWorld } from "./google-calendar-world";

/**
 * When syncing stops working (spec 013, T010, User Story 5; research R7's
 * table): what ends the connection, what's tried again, and who is told.
 */

const fixtures = new Fixtures();
let world: CalendarWorld;
let dana: TestMember;
let yossi: TestMember;
let appointment: string;

beforeAll(async () => {
  requireSupabaseApi();
  world = await startCalendarWorld(fixtures);
});
afterAll(async () => {
  await world.fake.close();
  await fixtures.cleanUp();
});
/** Two connected adults, up to date. */
beforeEach(async () => {
  world.fake.reset();
  for (const level of ["warn", "error"] as const) {
    vi.spyOn(console, level).mockImplementation(() => {});
  }
  dana = await world.connectedAdult("Calendar failures");
  yossi = await fixtures.memberWithLogin(dana.houseId, "admin", "Yossi");
  await world.connect(yossi);
  appointment = await world.appointment(dana);
  await world.sync(dana);
});

/** SC-005: whatever a test did, no connection ended by itself without its adult being told. */
afterEach(async () => {
  const { rows } = await sql<{ id: string }>`
    select c.id from google.calendar_connections c
    where c.house_id = ${dana.houseId} and c.ended_reason in ('access_lost', 'calendar_gone')
      and not exists (
        select from notifications.queue q
        where q.subject_type = 'calendar' and q.subject_id = c.id::text
          and q.member_id = c.member_id)`.execute(fixtures.db);
  expect(rows).toEqual([]);
});

const toldOf = async (member: TestMember) =>
  (await world.as(member, (tx) => listMine(tx))).notifications.filter(
    (each) => each.type === "calendar_sync_stopped",
  );
const screenOf = (member: TestMember) => world.as(member, getCalendarScreen);
const change = (title: string) => world.change(dana, appointment, { title });
const hours = (count: number) => () => new Date(Date.now() + count * 3_600_000);
/** Whether a waiting notification was taken back. */
const waiting = async () =>
  (
    await sql<{ withdrawn: boolean }>`
      select withdrawn_at is not null as withdrawn from notifications.queue
      where member_id = ${dana.memberId} and type = 'calendar_sync_stopped'
      order by created_at`.execute(fixtures.db)
  ).rows.map((row) => row.withdrawn);

describe("the calendar was deleted", () => {
  it("013 AC-5.1 a deleted Homi calendar stops the sync, tells the adult once, and the screen offers to start again", async () => {
    world.fake.deleteCalendar(world.calendarsOf(dana)[0]!.id);
    // Nothing to send: Homi doesn't call Google, and hasn't noticed.
    await world.sync(dana);
    expect(await toldOf(dana)).toEqual([]);

    await change("Doctor");
    await world.sync(dana);
    expect(await world.connectionOf(dana)).toMatchObject({
      ended_reason: "calendar_gone",
      removal: null,
      has_token: false,
      claimed_until: null,
    });
    expect(await toldOf(dana)).toMatchObject([{ link: "/profile/google-calendar" }]);
    expect(await screenOf(dana)).toEqual({
      connected: null,
      stopped: "calendar_gone",
      removal: null,
    });

    // It's over: more changes call nobody and tell nobody.
    world.fake.calls.length = 0;
    await change("Doctor again");
    await world.sync(dana);
    expect(world.fake.calls).toEqual([]);
    expect(await toldOf(dana)).toHaveLength(1);

    // Nobody else in the house is told, and theirs goes on.
    expect(await toldOf(yossi)).toEqual([]);
    expect(await screenOf(yossi)).toMatchObject({ connected: { progress: { state: "worked" } } });

    // Starting again: a new calendar, filled.
    await world.connect(dana);
    expect(await waiting()).toEqual([true]);
    await world.sync(dana);
    expect(world.calendarsOf(dana)).toHaveLength(1);
    expect(world.titlesOf(dana)).toEqual(["Doctor again"]);
    expect(await screenOf(dana)).toMatchObject({ stopped: null });
  });
});

describe("the access was withdrawn", () => {
  it("013 AC-5.2 withdrawn access stops the sync, forgets the token, tells the adult once, and the screen offers to connect", async () => {
    world.fake.withdraw(world.accountOf(dana));
    await change("Doctor");
    await world.sync(dana);
    await world.sync(dana);
    expect(await world.connectionOf(dana)).toMatchObject({
      ended_reason: "access_lost",
      last_error: "invalid_grant",
      has_token: false,
    });
    expect(await toldOf(dana)).toHaveLength(1);
    expect(await toldOf(yossi)).toEqual([]);
    expect(await screenOf(dana)).toEqual({
      connected: null,
      stopped: "access_lost",
      removal: null,
    });
  });

  it("013 AC-5.2 so do a stored token that can't be read, and a permission that's missing", async () => {
    // The key was changed, for one.
    await sql`update google.calendar_tokens t set secret = ${randomBytes(60)}
      from google.calendar_connections c
      where c.id = t.connection_id and c.member_id = ${dana.memberId}`.execute(fixtures.db);
    await change("Unreadable");
    await world.sync(dana);
    expect(await world.connectionOf(dana)).toMatchObject({
      ended_reason: "access_lost",
      last_error: "token_unreadable",
    });
    // The access itself is fine, and the calendar call refuses it.
    await world.connect(dana);
    await world.sync(dana);
    await change("Refused");
    const client = {
      ...world.client,
      accessToken: async (token: string) => {
        const access = await world.client.accessToken(token);
        world.fake.failNext({ status: 403, reason: "ACCESS_TOKEN_SCOPE_INSUFFICIENT" });
        return access;
      },
    };
    await world.sync(dana, { client });
    expect(await world.connectionOf(dana)).toMatchObject({
      ended_reason: "access_lost",
      last_error: "access_token_scope_insufficient",
    });
    expect(await toldOf(dana)).toHaveLength(2);
  });

  it("an adult who connects again while the old access fails keeps the new one", async () => {
    world.fake.withdraw(world.accountOf(dana));
    await change("Doctor");
    const client = {
      ...world.client,
      accessToken: async (token: string) => {
        // The answer about the old access comes after they connected again.
        const answer = world.client.accessToken(token);
        await answer.catch(() => {});
        await world.connect(dana);
        return answer;
      },
    };
    await world.sync(dana, { client });
    expect(await toldOf(dana)).toEqual([]);
    expect(await world.connectionOf(dana)).toMatchObject({ ended_reason: null, has_token: true });
    await world.sync(dana);
    expect(world.titlesOf(dana)).toEqual(["Doctor"]);
  });
});

describe("taking back what's still waiting", () => {
  it.each(["another account", "disconnecting"])("%s withdraws it", async (how) => {
    world.fake.setAccountMode(world.accountOf(dana), "failing");
    await change("Doctor");
    for (const count of [0, 24.1]) await world.sync(dana, { clock: hours(count) });
    expect(await waiting()).toEqual([false]);
    if (how === "disconnecting") await world.as(dana, disconnectCalendar);
    else await world.connect(dana, "second");
    expect(await waiting()).toEqual([true]);
  });
});

describe("a calendar Google may have made without telling", () => {
  it("013 AC-6.3 isn't tried again for an hour, and disconnecting says it may have to be deleted by hand", async () => {
    const eve = await world.connectedAdult("Unsure calendar");
    await world.appointment(eve);
    let tries = 0;
    const client = {
      ...world.client,
      createCalendar: async (...input: Parameters<typeof world.client.createCalendar>) => {
        tries++;
        await world.client.createCalendar(...input);
        throw new GoogleCallError("temporary", "timeout");
      },
    };
    for (const count of [0, 0.1, 0.9]) await world.sync(eve, { client, clock: hours(count) });
    expect(tries).toBe(1);
    expect(await world.connectionOf(eve)).toMatchObject({
      last_error: "calendar_unsure",
      claimed_until: null,
      ended_reason: null,
    });
    await world.sync(eve, { client, clock: hours(1.1) });
    expect(tries).toBe(2);

    await world.as(eve, disconnectCalendar);
    expect(await screenOf(eve)).toEqual({ connected: null, stopped: null, removal: "gave_up" });
  });

  it("is made at the next try when Google only said it was busy", async () => {
    const eve = await world.connectedAdult("Busy calendar");
    const busy = {
      ...world.client,
      createCalendar: () => Promise.reject(new GoogleCallError("temporary", "busy", 503)),
    };
    await world.sync(eve, { client: busy });
    await world.sync(eve);
    expect(world.calendarsOf(eve)).toHaveLength(1);
  });
});

describe("an outage", () => {
  it("013 AC-5.3 an outage tells the adult once after 24 hours and goes on trying", async () => {
    world.fake.setAccountMode(world.accountOf(dana), "failing");
    await change("Doctor");
    const attempts = async (count: number) => world.sync(dana, { clock: hours(count) });
    for (const count of [0, 12, 23.9]) await attempts(count);
    expect(await toldOf(dana)).toEqual([]);
    for (const count of [24.1, 30, 48, 100]) await attempts(count);
    expect(await toldOf(dana)).toHaveLength(1);
    expect(await toldOf(yossi)).toEqual([]);
    // Still connected, and still trying.
    expect(await world.connectionOf(dana)).toMatchObject({ ended_reason: null, has_token: true });

    world.fake.setAccountMode(world.accountOf(dana), "ok");
    await attempts(101);
    expect(world.titlesOf(dana)).toEqual(["Doctor"]);
    expect(await world.connectionOf(dana)).toMatchObject({ failing_since: null, told_at: null });
    // What was still waiting to be sent is taken back.
    expect(await waiting()).toEqual([true]);

    // A later outage is a new one.
    world.fake.setAccountMode(world.accountOf(dana), "busy");
    await change("Again");
    for (const count of [200, 225]) await attempts(count);
    expect(await toldOf(dana)).toHaveLength(2);
  });

  it("013 AC-5.3 a refusal without a known reason, a lost answer and a fault of Homi's own are tried again too", async () => {
    const access = world.client.accessToken;
    const failing: [string, Parameters<CalendarWorld["sync"]>[1]][] = [
      [
        "http_403",
        {
          client: {
            ...world.client,
            accessToken: async (token) => {
              const answer = await access(token);
              world.fake.failNext({ status: 403, reason: null });
              return answer;
            },
          },
        },
      ],
      [
        "internal",
        { client: { ...world.client, accessToken: () => Promise.reject(new Error("A fault")) } },
      ],
    ];
    for (const [code, options] of failing) {
      await change(code);
      await world.sync(dana, options);
      expect(await world.connectionOf(dana)).toMatchObject({
        ended_reason: null,
        last_error: code,
      });
    }
    expect(await toldOf(dana)).toEqual([]);
    await world.sync(dana);
    expect(world.titlesOf(dana)).toEqual(["internal"]);
  });
});
