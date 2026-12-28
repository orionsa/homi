import { sql } from "kysely";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { CALENDARS_PER_RUN, type GoogleClient } from "@/modules/google";
import { deleteTask, getTask, zonedMoment } from "@/modules/tasks";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";
import {
  APP_URL,
  day,
  startCalendarWorld,
  ZONE,
  type CalendarWorld,
} from "./google-calendar-world";

/**
 * The sync itself (spec 013, T007; research R3–R5): the real module, the local
 * database, and what a fake Google received. When it runs is T008's.
 */

const fixtures = new Fixtures();
let world: CalendarWorld;
let dana: TestMember;

beforeAll(async () => {
  requireSupabaseApi();
  world = await startCalendarWorld(fixtures);
});
afterAll(async () => {
  await world.fake.close();
  await fixtures.cleanUp();
});
beforeEach(async () => {
  world.fake.reset();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  dana = await world.connectedAdult("Calendar sync house");
});

const at = (date: string, time: string) => zonedMoment(date, time, ZONE).toISOString();
/** The client, with one of its calls replaced or watched. */
const clientWith = (changes: Partial<GoogleClient>): GoogleClient => ({
  ...world.client,
  ...changes,
});
const writes = () => world.fake.calls.filter((call) => !/^GET|\/token$/.test(call));

describe("the first sync", () => {
  it("013 AC-1.2 the first sync makes one calendar named Homi", async () => {
    await world.sync(dana);
    expect(world.calendarsOf(dana)).toEqual([
      expect.objectContaining({ summary: "Homi", timeZone: ZONE }),
    ]);
    expect(await world.connectionOf(dana)).toMatchObject({
      calendar_id: world.calendarsOf(dana)[0]!.id,
      last_synced_at: expect.any(Date),
      failing_since: null,
      claimed_until: null,
    });
  });

  it("013 AC-1.2 also when two syncs start at once", async () => {
    await world.appointment(dana);
    await Promise.all([world.sync(dana), world.sync(dana), world.sync(dana)]);
    expect(world.calendarsOf(dana)).toHaveLength(1);
    expect(world.titlesOf(dana)).toEqual(["Dentist"]);
    expect(writes()).toHaveLength(2);
  });

  it("013 AC-1.4 the first sync adds everything from today on, and nothing earlier", async () => {
    await world.appointment(dana, { title: "Today", date: day(0), startTime: "00:01" });
    await world.appointment(dana, { title: "Next week", date: day(7) });
    await world.appointment(dana, { title: "Yesterday", date: day(-1) });
    await world.event(dana, { title: "Under way", kind: "days", startOn: day(-2), endOn: day(1) });
    await world.event(dana, { title: "Over", date: day(-3) });
    await world.sync(dana);
    expect(world.titlesOf(dana)).toEqual(["Next week", "Today", "Under way"]);
  });

  it("100 entries go within a minute", async () => {
    await sql`
      insert into tasks.tasks (house_id, type, title, status, assignee_id, assigned_by, starts_at)
      select ${dana.houseId}, 'appointment', 'Appointment ' || n, 'accepted', ${dana.memberId},
        ${dana.memberId}, now() + n * interval '1 hour'
      from generate_series(1, 100) n`.execute(fixtures.db);
    const began = Date.now();
    await world.sync(dana);
    expect(world.entriesOf(dana)).toHaveLength(100);
    expect(Date.now() - began).toBeLessThan(60_000);
  });
});

describe("what an entry looks like", () => {
  it("013 AC-2.1 013 AC-2.2 013 AC-2.5 it has the title, times, location and a link, and nothing else of the house's", async () => {
    const id = await world.appointment(dana, {
      endTime: "16:45",
      location: "12 Herzl St",
      description: "A private note",
      forWhom: [dana.memberId],
    });
    await world.sync(dana);
    // The fake also refuses any other field, and a write that would email someone.
    expect(world.entriesOf(dana)).toEqual([
      {
        id: expect.stringMatching(/^[0-9a-f]{32}$/),
        status: "confirmed",
        summary: "Dentist",
        location: "12 Herzl St",
        description: `${APP_URL}/tasks/${id}`,
        start: { dateTime: at(day(3), "16:00"), timeZone: ZONE },
        end: { dateTime: at(day(3), "16:45"), timeZone: ZONE },
        transparency: "opaque",
        reminders: { useDefault: false, overrides: [] },
        madeBy: "homi",
      },
    ]);
  });

  it("013 AC-2.3 without an end time it lasts an hour, and Homi's appointment still has no end", async () => {
    const id = await world.appointment(dana);
    await world.sync(dana);
    expect(world.entriesOf(dana)[0]!.end).toEqual({
      dateTime: at(day(3), "17:00"),
      timeZone: ZONE,
    });
    expect((await world.as(dana, (tx) => getTask(tx, id)))!.endsAt).toBeNull();
  });

  it("013 AC-2.4 whole days cover exactly their days", async () => {
    await world.event(dana, { title: "One day", date: day(5) });
    await world.event(dana, { title: "Vacation", kind: "days", startOn: day(5), endOn: day(8) });
    await world.sync(dana);
    expect(world.entriesOf(dana).map(({ start, end }) => [start, end])).toEqual([
      [{ date: day(5) }, { date: day(6) }],
      [{ date: day(5) }, { date: day(9) }],
    ]);
  });
});

describe("following Homi", () => {
  it("013 AC-3.3 a changed title, time or location changes the same entry", async () => {
    const id = await world.appointment(dana);
    await world.sync(dana);
    const [before] = world.entriesOf(dana);
    const change = { title: "Doctor", startTime: "09:30", location: "Clinic" };
    await world.change(dana, id, change);
    await world.sync(dana);
    expect(world.entriesOf(dana)).toEqual([
      {
        ...before,
        summary: "Doctor",
        location: "Clinic",
        start: { dateTime: at(day(3), "09:30"), timeZone: ZONE },
        end: { dateTime: at(day(3), "10:30"), timeZone: ZONE },
      },
    ]);
  });

  it("nothing changed means no call to Google", async () => {
    await world.appointment(dana);
    await world.sync(dana);
    const { length } = world.fake.calls;
    await world.sync(dana);
    await world.sync(dana);
    expect(world.fake.calls).toHaveLength(length);
  });

  it("one moved to a day before the sync began keeps its entry, and is quiet afterwards", async () => {
    const id = await world.appointment(dana);
    await world.sync(dana);
    await world.change(dana, id, { date: day(-4) });
    await world.sync(dana);
    const [entry] = world.entriesOf(dana);
    expect(entry!.start).toEqual({ dateTime: at(day(-4), "16:00"), timeZone: ZONE });
    const { length } = world.fake.calls;
    await world.sync(dana);
    expect(world.fake.calls).toHaveLength(length);
    // And it's still followed.
    await world.change(dana, id, { title: "Moved back in time" });
    await world.sync(dana);
    expect(world.titlesOf(dana)).toEqual(["Moved back in time"]);
  });

  it("a change made while a sync is going isn't missed", async () => {
    const id = await world.appointment(dana);
    let changed = false;
    const client = clientWith({
      insertEntry: async (...input) => {
        const answer = await world.client.insertEntry(...input);
        if (!changed) {
          changed = true;
          await world.change(dana, id, { title: "Changed meanwhile" });
          // Its own sync finds the calendar taken, and leaves.
          await world.sync(dana);
          expect(world.titlesOf(dana)).toEqual(["Dentist"]);
        }
        return answer;
      },
    });
    await world.sync(dana, { client });
    expect(world.titlesOf(dana)).toEqual(["Changed meanwhile"]);
  });
});

describe("Homi stays in charge", () => {
  const synced = async () => {
    const id = await world.appointment(dana);
    await world.sync(dana);
    const calendarId = world.calendarsOf(dana)[0]!.id;
    return { id, calendarId, entryId: world.entriesOf(dana)[0]!.id };
  };

  it("013 AC-4.1 a change or deletion in Google changes nothing in Homi or in another calendar", async () => {
    const yossi = await fixtures.memberWithLogin(dana.houseId, "adult", "Yossi");
    await world.connect(yossi);
    await world.event(dana, { participants: [dana.memberId, yossi.memberId] });
    const { id, calendarId, entryId } = await synced();
    const homi = await world.as(dana, (tx) => getTask(tx, id));
    const other = world.entriesOf(yossi);
    expect(other).toHaveLength(1);

    const { length } = world.fake.calls;
    world.fake.changeEntry(calendarId, entryId, { summary: "Mine now" });
    for (const entry of world.entriesOf(dana)) world.fake.deleteEntry(calendarId, entry.id);
    await world.sync(dana);
    expect(await world.as(dana, (tx) => getTask(tx, id))).toEqual(homi);
    expect(world.entriesOf(yossi)).toEqual(other);
    expect(world.fake.calls).toHaveLength(length);
  });

  it("013 AC-4.2 the next change in Homi puts Homi's title, time and location back", async () => {
    const { id, calendarId, entryId } = await synced();
    // A copy: the fake changes its own.
    const before = structuredClone(world.entriesOf(dana)[0]);
    world.fake.changeEntry(calendarId, entryId, {
      summary: "Mine now",
      location: "Elsewhere",
      start: { date: day(20) },
      end: { date: day(21) },
    });
    // Only the note changes, which Google never gets.
    await world.change(dana, id, { description: "Bring the X-ray" });
    await world.sync(dana);
    expect(world.entriesOf(dana)).toEqual([before]);
  });

  it("013 AC-4.3 the next change in Homi brings a deleted entry back, once, also when Google won't restore it", async () => {
    for (const answer of ["restores", "refuses", "stays_cancelled"] as const) {
      dana = await world.connectedAdult(`Google ${answer}`);
      world.fake.setRestoring(answer);
      const { id, calendarId, entryId } = await synced();
      world.fake.deleteEntry(calendarId, entryId);
      await world.change(dana, id, { title: "Doctor" });
      await world.sync(dana);
      expect(world.titlesOf(dana), answer).toEqual(["Doctor"]);
      // And it's followed from here on, whichever entry it is.
      await world.change(dana, id, { title: "Doctor again" });
      await world.sync(dana);
      expect(world.titlesOf(dana), answer).toEqual(["Doctor again"]);
    }
  });

  it("013 AC-4.4 the adult's own entry is left as it is", async () => {
    const { id, calendarId } = await synced();
    const own = world.fake.addOwnEntry(calendarId, "My own");
    const before = structuredClone(world.fake.calendars.get(calendarId)!.entries.get(own));
    await world.change(dana, id, { title: "Doctor" });
    await world.sync(dana);
    await world.as(dana, (tx) => deleteTask(tx, id));
    await world.sync(dana);
    expect(world.entriesOf(dana)).toEqual([before]);
  });
});

describe("when Google doesn't answer", () => {
  it("013 AC-5.4 several changes while Google was away become one entry with the latest state", async () => {
    await world.sync(dana);
    world.fake.setMode("busy");
    const id = await world.appointment(dana);
    await world.sync(dana);
    for (const title of ["Second", "Third"]) {
      await world.change(dana, id, { title });
      await world.sync(dana);
    }
    const failing = await world.connectionOf(dana);
    expect(failing).toMatchObject({
      failing_since: expect.any(Date),
      last_error: "rate_limit_exceeded",
      ended_reason: null,
      claimed_until: null,
    });

    world.fake.setMode("ok");
    world.fake.calls.length = 0;
    await world.sync(dana);
    expect(world.titlesOf(dana)).toEqual(["Third"]);
    expect(writes()).toHaveLength(1);
    expect(await world.connectionOf(dana)).toMatchObject({ failing_since: null, last_error: null });
  });

  it("the first failure in a row is the one that counts", async () => {
    world.fake.setMode("busy");
    const hours = (count: number) => () => new Date(Date.now() + count * 3_600_000);
    await world.sync(dana, { clock: hours(1) });
    const { failing_since } = await world.connectionOf(dana);
    await world.sync(dana, { clock: hours(5) });
    expect((await world.connectionOf(dana)).failing_since).toEqual(failing_since);
  });

  it("an answer lost after Google did the work makes no second entry", async () => {
    await world.sync(dana);
    const id = await world.appointment(dana);
    world.fake.setMode("losing");
    await world.sync(dana);
    expect(world.titlesOf(dana)).toEqual(["Dentist"]);
    expect((await world.connectionOf(dana)).last_error).toBe("network");

    await world.change(dana, id, { title: "Doctor" });
    world.fake.setMode("ok");
    await world.sync(dana);
    expect(world.titlesOf(dana)).toEqual(["Doctor"]);
  });

  it("an entry whose answer was lost goes too, when its appointment did", async () => {
    await world.sync(dana);
    const id = await world.appointment(dana);
    world.fake.setMode("losing");
    await world.sync(dana);
    await world.as(dana, (tx) => deleteTask(tx, id));
    world.fake.setMode("ok");
    await world.sync(dana);
    expect(world.entriesOf(dana)).toEqual([]);
  });

  it("one adult's failure doesn't stop the others", async () => {
    const yossi = await fixtures.memberWithLogin(dana.houseId, "adult", "Yossi");
    await world.connect(yossi);
    world.fake.setAccountMode(world.accountOf(dana), "failing");
    await world.event(dana, { participants: [dana.memberId, yossi.memberId] });
    await world.sync(dana);
    expect(world.entriesOf(dana)).toEqual([]);
    expect(world.titlesOf(yossi)).toEqual(["Holiday"]);
  });

  it("deleting a thing whose calendar is gone is noticed, not taken for done", async () => {
    const id = await world.appointment(dana);
    await world.sync(dana);
    world.fake.deleteCalendar(world.calendarsOf(dana)[0]!.id);
    await world.as(dana, (tx) => deleteTask(tx, id));
    await world.sync(dana);
    expect((await world.connectionOf(dana)).last_error).toBe("calendar_gone");
  });
});

describe("limits", () => {
  it("someone who disconnects midway gets nothing more written", async () => {
    for (const title of ["One", "Two", "Three"]) await world.appointment(dana, { title });
    const client = clientWith({
      insertEntry: async (...input) => {
        const answer = await world.client.insertEntry(...input);
        await world.as(dana, (tx) => sql`select google.disconnect_calendar()`.execute(tx));
        return answer;
      },
    });
    world.fake.calls.length = 0;
    await world.sync(dana, { client });
    // One entry of the three; then only the calendar's own removal (T011).
    expect(writes().map((call) => call.split(" ")[0])).toEqual(["POST", "POST", "DELETE"]);
    expect(await world.connectionOf(dana)).toMatchObject({
      ended_reason: "disconnected",
      removal: "done",
      last_synced_at: null,
      last_error: null,
      claimed_until: null,
    });
  });

  it("a calendar being made while they disconnect is saved, and removed by the same run", async () => {
    const client = clientWith({
      createCalendar: async (...input) => {
        await world.as(dana, (tx) => sql`select google.disconnect_calendar()`.execute(tx));
        return world.client.createCalendar(...input);
      },
    });
    await world.sync(dana, { client });
    expect(await world.connectionOf(dana)).toMatchObject({
      calendar_id: expect.any(String),
      removal: "done",
      has_token: false,
    });
    expect(world.calendarsOf(dana)).toEqual([]);
  });

  it.each([
    ["after a change", 60, true],
    ["for everyone", 200, false],
  ])(
    "a sync %s starts no call after %i seconds, and the next one goes on",
    async (_, seconds, one) => {
      for (const title of ["One", "Two", "Three"]) await world.appointment(dana, { title });
      let now = Date.now();
      const client = clientWith({
        insertEntry: async (...input) => {
          now += (seconds / 2) * 1000;
          return world.client.insertEntry(...input);
        },
      });
      const which = one ? {} : { houseId: undefined, houses: [dana.houseId] };
      await world.sync(dana, { client, clock: () => new Date(now), ...which });
      expect(world.entriesOf(dana)).toHaveLength(2);
      // Running out of time isn't a failure.
      expect(await world.connectionOf(dana)).toMatchObject({
        failing_since: null,
        last_synced_at: null,
        claimed_until: null,
      });
      await world.sync(dana);
      expect(world.entriesOf(dana)).toHaveLength(3);
    },
  );

  it("a claim that was never released ends by itself after 5 minutes", async () => {
    const claimedFor = (minutes: number) =>
      sql`update google.calendar_connections
        set claimed_until = now() + ${minutes} * interval '1 minute'
        where member_id = ${dana.memberId}`.execute(fixtures.db);
    await claimedFor(1);
    await world.sync(dana);
    expect(world.calendarsOf(dana)).toEqual([]);
    await claimedFor(-1);
    await world.sync(dana);
    expect(world.calendarsOf(dana)).toHaveLength(1);
  });

  it(`one run takes ${CALENDARS_PER_RUN} adults at most, the longest-waiting first`, async () => {
    // One house's adults are enough: each has a calendar of their own.
    const adults = [dana];
    while (adults.length < CALENDARS_PER_RUN + 2) {
      const adult = await fixtures.memberWithLogin(dana.houseId, "adult", `Adult ${adults.length}`);
      await world.connect(adult);
      adults.push(adult);
    }
    const everyone = { houseId: undefined, houses: [dana.houseId] };
    await world.sync(dana, everyone);
    expect(adults.filter((adult) => world.calendarsOf(adult).length > 0)).toEqual(
      adults.slice(0, CALENDARS_PER_RUN),
    );
    await world.sync(dana, everyone);
    expect(adults.every((adult) => world.calendarsOf(adult).length === 1)).toBe(true);
  }, 60_000);

  it("someone who was removed, and a deleted house, are left alone", async () => {
    await sql`update identity.members set removed_at = now(), removed_reason = 'removed'
      where id = ${dana.memberId}`.execute(fixtures.db);
    await world.sync(dana);
    expect(world.fake.calls.filter((call) => call.includes("/calendar/"))).toEqual([]);
  });
});
