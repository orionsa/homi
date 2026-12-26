import { createHash, randomBytes } from "node:crypto";

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { startFakeGoogle, type FakeGoogle } from "../tests/fakes/google-server";
import { checkCalendar, realGoogle, type Google, type Tokens } from "./check-google-calendar.ts";
import { localDatabase } from "./google-next-night.ts";

const ACCOUNT = "owner.check@example.com";
const REDIRECT = "http://localhost:3000/google/callback";
let fake: FakeGoogle;
let google: Google;
let tokens: Tokens;

/** A lasting access with one permission, as connecting in the app gives. */
async function connected(permission: "files" | "calendar"): Promise<string> {
  const verifier = randomBytes(32).toString("base64url");
  const code = fake.issueCode({
    email: ACCOUNT,
    redirectUri: REDIRECT,
    challenge: createHash("sha256").update(verifier).digest("base64url"),
    files: permission === "files",
    calendar: permission === "calendar",
  });
  const answer = await fetch(`${fake.url}/token`, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      code_verifier: verifier,
      redirect_uri: REDIRECT,
      client_id: "fake-client",
      client_secret: "fake-client-secret",
    }),
  });
  return ((await answer.json()) as { refresh_token: string }).refresh_token;
}

beforeAll(async () => {
  fake = await startFakeGoogle();
  google = {
    clientId: "fake-client",
    clientSecret: "fake-client-secret",
    tokenUrl: `${fake.url}/token`,
    calendarsUrl: `${fake.url}/calendar/v3/calendars`,
    filesUrl: `${fake.url}/drive/v3/files`,
  };
});
afterAll(() => fake.close());
beforeEach(async () => {
  fake.reset();
  tokens = { calendar: await connected("calendar"), drive: await connected("files") };
});

/** Runs it with a person who does each thing in `hands`, in order. Returns all that's shown. */
async function run(hands: ((calendarId: string) => void)[]) {
  const said: string[] = [];
  const asked: string[] = [];
  const steps = [...hands];
  const failure = await checkCalendar(
    google,
    tokens,
    async (request) => {
      asked.push(request);
      const step = steps.shift();
      if (!step) throw new Error("asked more than expected");
      step([...fake.calendars.values()].find((each) => each.summary === "Homi check")!.id);
    },
    (line) => said.push(line),
  ).then(
    () => null,
    (error: Error) => error.message,
  );
  return { said, asked, failure };
}
const deleteEntry = (calendarId: string) =>
  fake.deleteEntry(calendarId, [...fake.calendars.get(calendarId)!.entries.keys()][0]!);
const deleteCalendar = (calendarId: string) => fake.deleteCalendar(calendarId);
const nothing = () => undefined;

describe("google:check-calendar", () => {
  it("answers the three questions, and leaves other calendars alone", async () => {
    // Another calendar in the same account, with an entry of the person's own.
    const access = await fetch(google.tokenUrl, {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: tokens.calendar,
        client_id: "fake-client",
        client_secret: "fake-client-secret",
      }),
    }).then(async (answer) => ((await answer.json()) as { access_token: string }).access_token);
    await fetch(google.calendarsUrl, {
      method: "POST",
      headers: { Authorization: `Bearer ${access}` },
      body: JSON.stringify({ summary: "Homi", timeZone: "Asia/Jerusalem" }),
    });
    const [other] = fake.calendars.values();
    fake.addOwnEntry(other!.id, "Mine");
    const before = structuredClone(other);

    const { said, asked, failure } = await run([deleteEntry, deleteCalendar]);
    expect(failure).toBeNull();
    expect(asked).toHaveLength(2);
    expect(said).toEqual([
      "Answer 1: YES, an update brings back an entry deleted by hand (Google answered 200).",
      "Answer 2: looking at a deleted calendar answers 404.",
      "Answer 3: YES, the Google Sheets connection still works after the calendar is gone.",
    ]);
    expect([...fake.calendars.values()]).toEqual([before]);
  });

  it("says when an update doesn't bring the entry back", async () => {
    for (const [answer, status] of [
      ["refuses", 404],
      ["stays_cancelled", 200],
    ] as const) {
      fake.setRestoring(answer);
      const { said } = await run([deleteEntry, deleteCalendar]);
      expect(said[0]).toBe(
        `Answer 1: NO, an update doesn't bring back an entry deleted by hand (Google answered ${status}).`,
      );
    }
  });

  it("asks again when the entry or the calendar is still there", async () => {
    const { asked, said } = await run([nothing, deleteEntry, nothing, deleteCalendar]);
    expect(asked[1]).toMatch(/still there/);
    expect(asked[3]).toMatch(/still there/);
    expect(said).toHaveLength(3);
  });

  it("gives no answer when Google's isn't about what was deleted", async () => {
    // The whole calendar deleted at the first step, not the entry.
    const wrongThing = await run([deleteCalendar]);
    expect(wrongThing.failure).toMatch(/delete only the entry/);
    expect(wrongThing.said).toEqual([]);

    // Busy at the second look at the entry, after an update that worked.
    const realFetch = globalThis.fetch;
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      const answer = await realFetch(url, init);
      if (init?.method === "PUT") fake.failNext({ status: 503 });
      return answer;
    });
    const busyLater = await run([deleteEntry]).finally(() => spy.mockRestore());
    expect(busyLater.failure).toMatch(/after the update.*503/);
    expect(busyLater.said).toEqual([]);

    // Busy when looking at the deleted calendar.
    const busy = await run([
      deleteEntry,
      (id) => {
        deleteCalendar(id);
        fake.failNext({ status: 429 });
      },
    ]);
    expect(busy.failure).toMatch(/second question.*429/);
    expect(busy.said).toHaveLength(1);
    expect(fake.calendars.size).toBe(0);
  });

  it("doesn't call it an answer when the calendar may never have been deleted", async () => {
    const { said } = await run([deleteEntry, nothing, nothing, nothing]);
    expect(said[1]).toMatch(/If you did delete the calendar.*if not, run this again/);
    expect(fake.calendars.size).toBe(0);
  });

  it("removes its calendar when it's stopped half way", async () => {
    const { failure, said } = await run([]);
    expect(failure).toBe("asked more than expected");
    expect(said).toEqual([]);
    expect(fake.calendars.size).toBe(0);
  });

  it("stops before making anything when a connection doesn't work", async () => {
    const good = tokens;
    tokens = { ...good, drive: "made-up" };
    expect((await run([])).failure).toMatch(/Google Sheets connection doesn't work.*400/);
    tokens = { ...good, calendar: "made-up" };
    expect((await run([])).failure).toMatch(/Google Calendar connection doesn't work.*400/);
    expect(fake.calendars.size).toBe(0);
  });

  it("013 AC-6.7 prints no token, address or id", async () => {
    let calendarId = "";
    const { said, asked } = await run([
      (id) => {
        calendarId = id;
        deleteEntry(id);
      },
      deleteCalendar,
    ]);
    const shown = [...said, ...asked].join("\n");
    for (const secret of [calendarId, ACCOUNT, tokens.calendar, tokens.drive]) {
      expect(secret).not.toBe("");
      expect(shown).not.toContain(secret);
    }
    expect(shown).not.toMatch(/fake-|@|[0-9a-f]{32}/);
  });

  it("refuses any database but the local one, and the fake Google", () => {
    const local = "postgresql://postgres@127.0.0.1:54322/postgres";
    const elsewhere = "postgresql://postgres@db.example.com:6543/postgres";
    expect(localDatabase({ HOMI_ENV: "local", DATABASE_URL: elsewhere })).toMatch(/only works/);
    expect(localDatabase({ HOMI_ENV: "production", DATABASE_URL: local })).toMatch(/only works/);

    const settings = {
      GOOGLE_DRIVE_CLIENT_ID: "made-up",
      GOOGLE_DRIVE_CLIENT_SECRET: "made-up",
      GOOGLE_TOKEN_KEY: "made-up",
    };
    expect(realGoogle(settings)).toMatchObject({
      calendarsUrl: "https://www.googleapis.com/calendar/v3/calendars",
    });
    expect(realGoogle({ ...settings, GOOGLE_API_URL: "http://127.0.0.1:3010" })).toMatch(/fake/);
    expect(realGoogle({ ...settings, GOOGLE_TOKEN_KEY: undefined })).toMatch(/missing/);
  });
});
