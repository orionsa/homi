import { randomInt } from "node:crypto";

import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import {
  addDays,
  answerTask,
  cancelTask,
  deleteEvent,
  deleteTask,
  isTaskError,
  listForPersonalCalendar,
  markDone,
  restoreEvent,
  restoreTask,
  undoDone,
  updateTask,
} from "@/modules/tasks";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";
import { day, startCalendarWorld, type CalendarWorld } from "./google-calendar-world";

/**
 * SC-003 (spec 013, research R14): long random sequences of changes, with
 * Google failing at random. Once it answers again, both adults' calendars hold
 * exactly what Homi says belongs there, once each.
 *
 * A failure names its seed. To repeat it: CALENDAR_SEED=<seed> npx vitest run
 * --config vitest.integration.config.ts google-calendar-random
 */

const SEQUENCES = 4;
const CHANGES = 60;
/** A check in the middle, after this many changes. */
const CHECK_EVERY = 15;

const fixtures = new Fixtures();
let world: CalendarWorld;

beforeAll(async () => {
  requireSupabaseApi();
  world = await startCalendarWorld(fixtures);
});
afterAll(async () => {
  await world.fake.close();
  await fixtures.cleanUp();
});

/** Repeatable random numbers from 0 to 1 (mulberry32). */
function randomFrom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** What Homi says belongs in this adult's calendar, and what's there. */
async function compare(member: TestMember, name: string): Promise<void> {
  const { rows } = await sql<{ source_id: string }>`
    select source_id from google.calendar_entries
    where member_id = ${member.memberId} and deleted_at is null`.execute(fixtures.db);
  const belongs = await world.as(member, (tx) =>
    listForPersonalCalendar(tx, { from: day(0), keep: rows.map((row) => row.source_id) }),
  );
  const at = (each: { dateTime: string } | { date: string }) =>
    "date" in each ? each.date : new Date(each.dateTime).toISOString();
  const there = world
    .entriesOf(member)
    .map((each) =>
      [each.description, each.summary, each.location ?? "", at(each.start), at(each.end)].join(" "),
    );
  const expected = belongs.map(({ time, ...thing }) => {
    const times =
      "firstDay" in time
        ? // Google's last day isn't part of the entry.
          [time.firstDay, addDays(time.lastDay, 1)]
        : [
            time.startsAt.toISOString(),
            (time.endsAt ?? new Date(time.startsAt.getTime() + 3_600_000)).toISOString(),
          ];
    const link = `https://homi.example/${thing.source}s/${thing.id}`;
    return [link, thing.title, thing.location ?? "", ...times].join(" ");
  });
  expect(there.sort(), name).toEqual(expected.sort());
}

describe("whatever happens", () => {
  const given = Number(process.env.CALENDAR_SEED ?? NaN);
  const seeds = Number.isNaN(given)
    ? Array.from({ length: SEQUENCES }, () => randomInt(1_000_000))
    : [given];

  it.each(seeds)(
    "013 SC-003 both calendars hold exactly what belongs there, once each (seed %i)",
    async (seed) => {
      for (const level of ["warn", "error"] as const) {
        vi.spyOn(console, level).mockImplementation(() => {});
      }
      const random = randomFrom(seed);
      const pick = <T>(from: readonly T[]): T => from[Math.floor(random() * from.length)]!;

      world.fake.reset();
      const dana = await world.connectedAdult(`Random house ${seed}`);
      const yossi = await fixtures.memberWithLogin(dana.houseId, "adult", "Yossi");
      await world.connect(yossi);
      // Both calendars exist: one whose making went wrong waits an hour (research R5).
      await world.sync(dana);
      const people = [dana, yossi];
      const tasks: string[] = [];
      const events: string[] = [];

      const occurrencesOf = async (id: string) =>
        (
          await sql<{ id: string }>`select id from tasks.tasks where series_id =
            (select series_id from tasks.tasks where id = ${id})`.execute(fixtures.db)
        ).rows.map((row) => row.id);
      const statusOf = async (id: string) =>
        (
          await sql<{ status: string }>`select status from tasks.tasks where id = ${id}`.execute(
            fixtures.db,
          )
        ).rows[0]!.status as "accepted";
      const place = () => pick([undefined, "The park", "12 Herzl St"]);
      const when = () => ({
        date: day(Math.floor(random() * 12) - 1),
        startTime: pick(["08:00", "17:30"]),
      });

      const add: (() => Promise<unknown>)[] = [
        async () =>
          tasks.push(
            await world.appointment(pick(people), {
              title: `Task ${tasks.length}`,
              ...when(),
              location: place(),
              assigneeId: pick([dana.memberId, yossi.memberId, null]),
            }),
          ),
        async () =>
          events.push(
            await world.event(pick(people), {
              title: `Event ${events.length}`,
              date: when().date,
              location: place(),
              participants: pick([
                [dana.memberId],
                [yossi.memberId],
                people.map((p) => p.memberId),
              ]),
            }),
          ),
        async () => {
          const id = await world.appointment(dana, {
            title: `Series ${tasks.length}`,
            date: day(1),
            assigneeId: undefined,
            repeat: { frequency: "daily", startsOn: day(1), endCount: 5 },
            rotation: people.map((person) => person.memberId),
          });
          tasks.push(...(await occurrencesOf(id)));
        },
      ];
      const alter: ((by: TestMember, id: string, event: string) => Promise<unknown>)[] = [
        (by, id) =>
          world.as(by, (tx) => answerTask(tx, id, { answer: "accept", seenStatus: "waiting" })),
        (by, id) => world.change(by, id, { title: `Renamed ${Math.floor(random() * 100)}` }),
        (by, id) => world.change(by, id, when()),
        (by, id) => world.as(by, (tx) => updateTask(tx, id, { location: "Moved" }, "one")),
        (by, id) => world.as(by, (tx) => updateTask(tx, id, { title: "From now on" }, "later")),
        async (by, id) => {
          const seenStatus = await statusOf(id);
          const assigneeId = pick([dana.memberId, yossi.memberId, null]);
          return world.change(by, id, { assigneeId, seenStatus });
        },
        async (by, id) => {
          const seenStatus = await statusOf(id);
          return world.as(by, (tx) => markDone(tx, id, { seenStatus }));
        },
        (by, id) => world.as(by, (tx) => undoDone(tx, id)),
        async (by, id) => {
          const seenStatus = await statusOf(id);
          return world.as(by, (tx) => cancelTask(tx, id, { seenStatus }));
        },
        (by, id) => world.as(by, (tx) => deleteTask(tx, id)),
        (by, id) => world.as(by, (tx) => deleteTask(tx, id, pick(["one", "later"]))),
        (by, id) => world.as(by, (tx) => restoreTask(tx, id)),
        (by, _, event) =>
          world.changeEvent(by, event, {
            title: `Event again ${Math.floor(random() * 100)}`,
            participants: pick([[dana.memberId], [yossi.memberId]]),
          }),
        (by, _, event) => world.as(by, (tx) => deleteEvent(tx, event)),
        (by, _, event) => world.as(by, (tx) => restoreEvent(tx, event)),
      ];

      let refused = 0;
      for (let count = 1; count <= CHANGES; count++) {
        const adding = tasks.length === 0 || events.length === 0 || random() < 0.3;
        try {
          if (adding) await pick(add)();
          else await pick(alter)(pick(people), pick(tasks), pick(events));
        } catch (error) {
          // Not every change fits every task, such as undoing one that isn't done.
          if (!isTaskError(error)) throw error;
          refused++;
        }
        world.fake.setMode(pick(["ok", "ok", "busy", "failing", "losing"]));
        if (random() < 0.6) await world.sync(dana);
        if (count % CHECK_EVERY === 0) {
          world.fake.setMode("ok");
          await world.sync(dana);
          for (const member of people)
            await compare(member, `seed ${seed}, after ${count} changes`);
        }
      }
      // Most of the changes were real ones.
      expect(refused, `seed ${seed}`).toBeLessThan(CHANGES * 0.7);
    },
    60_000,
  );
});
