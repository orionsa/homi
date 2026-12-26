import { randomBytes } from "node:crypto";

import { sql } from "kysely";
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from "vitest";

import {
  withSystemTransaction,
  withUserTransaction,
  type SignedInUser,
} from "@/lib/db/transaction";
import type { Env } from "@/lib/env";
import { googleCalendarSyncJob } from "@/lib/jobs/googleCalendarSync";
import { getCurrentMember } from "@/modules/identity";
import {
  answerTask,
  cancelTask,
  createUpcomingOccurrences,
  deleteEvent,
  deleteTask,
  markDone,
  restoreEvent,
  restoreTask,
  takeTask,
  undoDone,
  updateTask,
} from "@/modules/tasks";

import { Fixtures, requireSupabaseApi, withSwitches, type TestMember } from "./fixtures";
import { day, startCalendarWorld, type CalendarWorld } from "./google-calendar-world";

/**
 * The calendars follow Homi (spec 013, T008, User Story 3): changes through the
 * tasks module's real commands and the app's own actions, two connected adults,
 * and what the fake Google received.
 */

const signedIn = vi.hoisted(() => ({ user: null as SignedInUser | null }));
const membership = vi.hoisted(() => ({ read: async (): Promise<unknown> => null }));
/** What Next.js would run once the answer was sent. */
const afterwards = vi.hoisted(() => ({ work: [] as (() => Promise<void>)[] }));
vi.mock("@/lib/auth", () => ({
  getSession: async () => signedIn.user,
  getMembership: () => membership.read(),
  getReleaseSwitches: async () => new Map(),
}));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (work: () => Promise<void>) => void afterwards.work.push(work),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const { saveTaskAction, deleteTaskAction, restoreTaskAction } =
  await import("@/app/(app)/(shell)/tasks/actions");
const { saveEventAction } = await import("@/app/(app)/(shell)/events/actions");

const fixtures = new Fixtures();
let world: CalendarWorld;
let dana: TestMember;
let yossi: TestMember;

beforeAll(async () => {
  requireSupabaseApi();
  world = await startCalendarWorld(fixtures);
  const settings: Record<string, string | undefined> = {
    HOMI_ENV: "local",
    NEXT_PUBLIC_APP_URL: "http://localhost:3000",
    NEXT_PUBLIC_SUPABASE_URL: inject("supabaseUrl"),
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "not-used",
    DATABASE_URL: inject("databaseUrl"),
    SUPABASE_SERVICE_ROLE_KEY: "not-used",
    JOB_SECRET: "not-used-but-at-least-32-characters",
    VERCEL_URL: undefined,
    VERCEL_BRANCH_URL: undefined,
    TEST_USER_PASSWORD: undefined,
    HOMI_FAKE_PUSH: undefined,
    NEXT_PUBLIC_VAPID_PUBLIC_KEY: undefined,
    VAPID_PRIVATE_KEY: undefined,
    VAPID_SUBJECT: undefined,
    GOOGLE_DRIVE_CLIENT_ID: "fake-client",
    GOOGLE_DRIVE_CLIENT_SECRET: "fake-client-secret",
    GOOGLE_TOKEN_KEY: world.key.toString("base64"),
    GOOGLE_ACCOUNTS_URL: world.fake.url,
    GOOGLE_API_URL: world.fake.url,
  };
  for (const [name, value] of Object.entries(settings)) vi.stubEnv(name, value);
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await world.fake.close();
  await fixtures.cleanUp();
});
beforeEach(async () => {
  world.fake.reset();
  afterwards.work = [];
  vi.spyOn(console, "warn").mockImplementation(() => {});
  dana = await world.connectedAdult("Calendar changes house");
  yossi = await fixtures.memberWithLogin(dana.houseId, "adult", "Yossi");
  await world.connect(yossi);
  await world.sync(dana);
});

const entryIds = (member: TestMember) => world.entriesOf(member).map((entry) => entry.id);
const asked = (fields: Record<string, unknown> = {}) =>
  world.appointment(dana, { assigneeId: yossi.memberId, ...fields });
const accept = (id: string) =>
  world.as(yossi, (tx) => answerTask(tx, id, { answer: "accept", seenStatus: "waiting" }));

describe("appointments", () => {
  it("013 AC-3.1 an accepted, taken or own appointment arrives in that adult's calendar only", async () => {
    const waiting = await asked({ title: "Asked" });
    const pooled = await world.appointment(dana, { title: "Taken", assigneeId: null });
    await world.appointment(dana, { title: "Dana's own" });
    await accept(waiting);
    await world.as(yossi, (tx) => takeTask(tx, pooled));
    await world.sync(dana);
    expect(world.titlesOf(yossi)).toEqual(["Asked", "Taken"]);
    expect(world.titlesOf(dana)).toEqual(["Dana's own"]);
  });

  it("013 AC-3.2 one that waits for an answer is in neither calendar", async () => {
    const id = await asked();
    await world.sync(dana);
    expect([...world.titlesOf(dana), ...world.titlesOf(yossi)]).toEqual([]);
    await world.as(yossi, (tx) => answerTask(tx, id, { answer: "decline", seenStatus: "waiting" }));
    await world.sync(dana);
    expect([...world.titlesOf(dana), ...world.titlesOf(yossi)]).toEqual([]);
  });

  it("013 AC-3.4 one that's reassigned, returned, cancelled, deleted or made a to-do leaves the calendar", async () => {
    const leave: Record<string, (id: string) => Promise<unknown>> = {
      reassigned: (id) =>
        world.change(dana, id, { assigneeId: yossi.memberId, seenStatus: "accepted" }),
      returned: (id) => world.change(dana, id, { assigneeId: null, seenStatus: "accepted" }),
      cancelled: (id) => world.as(dana, (tx) => cancelTask(tx, id, { seenStatus: "accepted" })),
      deleted: (id) => world.as(dana, (tx) => deleteTask(tx, id)),
      "a to-do": (id) => world.change(dana, id, { type: "todo", confirmDrop: true }),
    };
    const ids = new Map<string, string>();
    for (const title of Object.keys(leave))
      ids.set(title, await world.appointment(dana, { title }));
    await world.sync(dana);
    expect(world.titlesOf(dana)).toEqual(Object.keys(leave).sort());
    for (const [title, step] of Object.entries(leave)) {
      await step(ids.get(title)!);
      await world.sync(dana);
      expect(world.titlesOf(dana), title).not.toContain(title);
    }
    expect(world.titlesOf(yossi)).toEqual([]);
  });

  it("013 AC-3.5 a done one stays", async () => {
    const id = await world.appointment(dana);
    await world.sync(dana);
    const before = entryIds(dana);
    await world.as(dana, (tx) => markDone(tx, id, { seenStatus: "accepted" }));
    await world.sync(dana);
    expect(entryIds(dana)).toEqual(before);
    await world.as(dana, (tx) => undoDone(tx, id));
    await world.sync(dana);
    expect(entryIds(dana)).toEqual(before);
  });

  it("013 AC-3.9 an undone or restored appointment or event is back, once", async () => {
    const id = await world.appointment(dana);
    const event = await world.event(dana);
    await world.sync(dana);
    const undoing = async (synced: boolean) => {
      await world.as(dana, (tx) => deleteTask(tx, id));
      await world.as(dana, (tx) => deleteEvent(tx, event));
      if (synced) {
        await world.sync(dana);
        expect(world.titlesOf(dana)).toEqual([]);
      }
      await world.as(dana, (tx) => restoreTask(tx, id));
      await world.as(dana, (tx) => restoreEvent(tx, event));
      await world.sync(dana);
      expect(world.titlesOf(dana)).toEqual(["Dentist", "Holiday"]);
    };
    // "Undo" before Google heard of it, and long after.
    await undoing(false);
    await undoing(true);
  });
});

describe("events", () => {
  it("013 AC-3.6 an event is in every participant's calendar, and leaves whoever is taken off it", async () => {
    const id = await world.event(dana);
    await world.sync(dana);
    expect([world.titlesOf(dana), world.titlesOf(yossi)]).toEqual([["Holiday"], []]);
    await world.changeEvent(dana, id, { participants: [dana.memberId, yossi.memberId] });
    await world.sync(dana);
    expect([world.titlesOf(dana), world.titlesOf(yossi)]).toEqual([["Holiday"], ["Holiday"]]);
    await world.changeEvent(dana, id, { participants: [yossi.memberId] });
    await world.sync(dana);
    expect([world.titlesOf(dana), world.titlesOf(yossi)]).toEqual([[], ["Holiday"]]);
  });
});

describe("repeating appointments", () => {
  const daily = (fields: Record<string, unknown> = {}) =>
    world.appointment(dana, {
      title: "Physio",
      date: day(0),
      repeat: { frequency: "daily", startsOn: day(0), endCount: 6 },
      ...fields,
    });
  const occurrences = async (id: string) =>
    (
      await sql<{ id: string }>`
        select id from tasks.tasks where deleted_at is null and series_id =
          (select series_id from tasks.tasks where id = ${id}) order by occurs_on`.execute(
        fixtures.db,
      )
    ).rows.map((row) => row.id);

  it("013 AC-3.7 each occurrence is an entry, and new occurrences are added as Homi makes them", async () => {
    const id = await daily({ repeat: { frequency: "daily", startsOn: day(0) } });
    await world.sync(dana);
    const before = (await occurrences(id)).length;
    expect(before).toBeGreaterThan(50);
    expect(world.entriesOf(dana)).toHaveLength(before);

    const later = new Date(Date.now() + 2 * 86_400_000);
    await withSystemTransaction((tx) => createUpcomingOccurrences(tx, later), fixtures.db);
    // Nobody opened Homi: the job sends them.
    await world.sync(dana, { houseId: undefined, houses: [dana.houseId] });
    expect(world.entriesOf(dana)).toHaveLength(before + 2);
    await world.as(dana, (tx) => deleteTask(tx, id, "later"));
  });

  it("013 AC-3.7 with rotation each adult has only their own turns", async () => {
    const id = await daily({ assigneeId: undefined, rotation: [dana.memberId, yossi.memberId] });
    await accept((await occurrences(id))[1]!);
    await world.sync(dana);
    const { rows } = await sql<{ assignee_id: string; count: number }>`
      select assignee_id, count(*)::int as count from tasks.tasks
      where house_id = ${dana.houseId} and status = 'accepted' group by 1`.execute(fixtures.db);
    const turns = new Map(rows.map((row) => [row.assignee_id, row.count]));
    expect(turns.size).toBe(2);
    expect(world.entriesOf(dana)).toHaveLength(turns.get(dana.memberId)!);
    expect(world.entriesOf(yossi)).toHaveLength(turns.get(yossi.memberId)!);
  });

  it("013 AC-3.8 changing just this one, or from now on, sends exactly the occurrences that changed", async () => {
    const ids = await occurrences(await daily());
    await world.sync(dana);
    const sent = async (step: Promise<unknown>) => {
      await step;
      world.fake.calls.length = 0;
      await world.sync(dana);
      return world.fake.calls.filter((call) => /^(POST|PUT|DELETE) .*\/events/.test(call)).length;
    };
    const one = world.as(dana, (tx) => updateTask(tx, ids[1]!, { title: "Just this" }, "one"));
    expect(await sent(one)).toBe(1);
    const later = world.as(dana, (tx) =>
      updateTask(tx, ids[4]!, { title: "From now on" }, "later"),
    );
    expect(await sent(later)).toBe(2);
    expect(world.titlesOf(dana)).toEqual([
      "From now on",
      "From now on",
      "Just this",
      "Physio",
      "Physio",
      "Physio",
    ]);
    expect(await sent(world.as(dana, (tx) => deleteTask(tx, ids[2]!, "one")))).toBe(1);
    expect(world.titlesOf(dana)).toHaveLength(5);
  });
});

describe("right after a change", () => {
  const signIn = (member: TestMember) => {
    signedIn.user = member.user;
    membership.read = () =>
      withUserTransaction(member.user, (tx) => getCurrentMember(tx), fixtures.db);
  };
  const form = (fields: Record<string, string>) => {
    const data = new FormData();
    for (const [name, value] of Object.entries(fields)) data.set(name, value);
    return data;
  };
  const appointmentForm = () =>
    form({
      type: "appointment",
      title: "Dentist",
      date: day(3),
      startTime: "16:00",
      assigneeId: dana.memberId,
    });
  const runAfterwards = async () => {
    for (const work of afterwards.work.splice(0)) await work();
  };

  it("013 AC-5.3 saving works at once while Google is slow, busy or away, and asks it nothing", async () => {
    signIn(dana);
    for (const mode of ["slow", "busy", "failing", "losing"] as const) {
      world.fake.setMode(mode);
      world.fake.calls.length = 0;
      expect(await saveTaskAction(null, appointmentForm())).toMatchObject({ done: "added" });
      expect(world.fake.calls, mode).toEqual([]);
      expect(afterwards.work.splice(0), mode).toHaveLength(1);
    }
    world.fake.setMode("ok");
    await world.sync(dana);
    expect(world.titlesOf(dana)).toHaveLength(4);
  });

  it("013 AC-3.3 what the app's own actions change arrives right after the answer", async () => {
    signIn(dana);
    await saveTaskAction(null, appointmentForm());
    await saveEventAction(
      null,
      form({ kind: "all_day", title: "Holiday", allDayDate: day(5), participants: dana.memberId }),
    );
    expect(world.titlesOf(dana)).toEqual([]);
    await runAfterwards();
    expect(world.titlesOf(dana)).toEqual(["Dentist", "Holiday"]);

    const { rows } = await sql<{ id: string }>`
      select id from tasks.tasks where house_id = ${dana.houseId}`.execute(fixtures.db);
    await deleteTaskAction(rows[0]!.id);
    await runAfterwards();
    expect(world.titlesOf(dana)).toEqual(["Holiday"]);
    await restoreTaskAction(rows[0]!.id);
    await runAfterwards();
    expect(world.titlesOf(dana)).toEqual(["Dentist", "Holiday"]);
  });

  it("a sync that breaks never reaches the action, and without the Google settings there's none", async () => {
    signIn(dana);
    vi.spyOn(console, "error").mockImplementation(() => {});
    await saveTaskAction(null, appointmentForm());
    const names = ["GOOGLE_DRIVE_CLIENT_ID", "GOOGLE_DRIVE_CLIENT_SECRET", "GOOGLE_TOKEN_KEY"];
    const before = names.map((name) => [name, process.env[name]] as const);
    for (const name of names) vi.stubEnv(name, undefined);
    try {
      await saveTaskAction(null, appointmentForm());
      expect(afterwards.work).toHaveLength(1);
    } finally {
      for (const [name, value] of before) vi.stubEnv(name, value);
    }
    // An unreadable token, for one: the key was changed.
    await sql`update google.calendar_tokens set secret = ${randomBytes(60)}
      where house_id = ${dana.houseId}`.execute(fixtures.db);
    await runAfterwards();
    expect(await world.connectionOf(dana)).toMatchObject({ last_error: "token_unreadable" });
  });
});

describe("the google-calendar-sync job", () => {
  const env = (homiEnv: string) =>
    ({
      HOMI_ENV: homiEnv,
      appUrl: "https://homi.example",
      GOOGLE_DRIVE_CLIENT_ID: "fake-client",
      GOOGLE_DRIVE_CLIENT_SECRET: "fake-client-secret",
      GOOGLE_TOKEN_KEY: world.key.toString("base64"),
    }) as Env;
  async function synced(settings: Env, on: readonly string[]): Promise<number> {
    const order: string[] = [];
    const sync = vi.fn(async () => void order.push("sync"));
    const remove = vi.fn(async () => void order.push("remove"));
    await withSwitches(fixtures.db, on, (db) =>
      googleCalendarSyncJob(() => settings, sync, remove).ownTransactions(db),
    );
    // Removals come first, whatever is switched on or set (013 AC-6.3).
    expect(order[0]).toBe("remove");
    expect(remove).toHaveBeenCalledTimes(1);
    return sync.mock.calls.length;
  }

  it("013 AC-6.8 in production with calendar or tasks off the job and the changes sync nothing", async () => {
    expect(await synced(env("production"), ["tasks"])).toBe(0);
    expect(await synced(env("production"), ["calendar"])).toBe(0);
    expect(await synced(env("production"), ["tasks", "calendar"])).toBe(1);
    expect(await synced(env("test"), [])).toBe(1);

    // After a change it asks the same question (src/lib/calendar/released.ts).
    const { isCalendarReleased } = await import("@/lib/calendar/released");
    await withSwitches(fixtures.db, ["tasks"], async (db) => {
      expect(await isCalendarReleased(db, env("production"))).toBe(false);
    });
  });

  it("013 AC-6.8 in production with calendar off, a change calls nobody", async () => {
    const { syncHouseCalendarsAfterResponse } = await import("@/lib/calendar/sync-after");
    const client = await import("@/lib/db/client");
    const settings = await import("@/lib/env");
    // Production's own settings refuse a fake Google, so they're handed over here.
    const { GOOGLE_ACCOUNTS_URL, GOOGLE_API_URL } = process.env;
    const production = { ...env("production"), GOOGLE_ACCOUNTS_URL, GOOGLE_API_URL } as Env;
    await world.appointment(dana);
    const afterChange = (on: readonly string[]) =>
      withSwitches(fixtures.db, on, async (db) => {
        const used = vi.spyOn(client, "getDb").mockReturnValue(db);
        const read = vi.spyOn(settings, "parseEnv").mockReturnValue(production);
        try {
          syncHouseCalendarsAfterResponse(dana.houseId);
          for (const work of afterwards.work.splice(0)) await work();
        } finally {
          read.mockRestore();
          used.mockRestore();
        }
      });
    world.fake.calls.length = 0;
    await afterChange(["tasks"]);
    await afterChange(["calendar"]);
    expect(world.fake.calls).toEqual([]);
    await afterChange(["tasks", "calendar"]);
    expect(world.fake.calls).not.toEqual([]);
  });

  it("a removal that breaks doesn't stop the syncs, and the job says it failed", async () => {
    const sync = vi.fn(async () => undefined);
    const remove = vi.fn(async () => Promise.reject(new Error("Removing broke")));
    const job = googleCalendarSyncJob(() => env("test"), sync, remove);
    await expect(job.ownTransactions(fixtures.db)).rejects.toThrow("Removing broke");
    expect(sync).toHaveBeenCalledTimes(1);
  });

  it("does nothing without the Google settings", async () => {
    expect(await synced({ HOMI_ENV: "local" } as Env, [])).toBe(0);
  });
});
