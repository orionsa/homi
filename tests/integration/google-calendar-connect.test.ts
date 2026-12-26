import { randomBytes } from "node:crypto";

import { sql } from "kysely";
import { NextRequest, type NextResponse } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from "vitest";

import { withUserTransaction, type SignedInUser } from "@/lib/db/transaction";
import { todayIn } from "@/lib/months";
import { connectCalendar, GoogleError, signState } from "@/modules/google";
import { open } from "@/modules/google/rules/token-crypto";
import { deleteHouse, getCurrentMember } from "@/modules/identity";

import { startFakeGoogle, type FakeGoogle } from "../fakes/google-server";
import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

/**
 * Connecting Google Calendar on the server (spec 013, T005; research R2): the
 * export's two route handlers with `?for=calendar`, the local database, and
 * the fake Google. Only who's signed in and the release switches are
 * stand-ins. What both kinds of visit share (the cookies, previews, a changed
 * state) is in google-connect.test.ts.
 */

const signedIn = vi.hoisted(() => ({ user: null as { id: string; email: string } | null }));
const released = vi.hoisted(() => ({ features: new Set<string>() }));
const membership = vi.hoisted(() => ({ read: async (): Promise<unknown> => null }));
vi.mock("@/lib/auth", () => ({
  getSession: async () => signedIn.user,
  getMembership: () => membership.read(),
}));
// The first sync's own tests are in google-calendar-sync.test.ts.
const syncAfter = vi.hoisted(() => ({ houses: [] as string[], removals: 0 }));
vi.mock("@/lib/calendar/remove-after", () => ({
  removeCalendarsAfterResponse: () => void syncAfter.removals++,
}));
vi.mock("@/lib/calendar/sync-after", () => ({
  syncHouseCalendarsAfterResponse: (houseId: string) => void syncAfter.houses.push(houseId),
}));
vi.mock("@/lib/release", () => ({
  isReleased: async (feature: string) => released.features.has(feature),
}));

const { GET: connect } = await import("@/app/google/connect/route");
const { GET: callback } = await import("@/app/google/callback/route");

const APP = "http://localhost:3000";
const START = { calendar: "/google/connect?for=calendar", drive: "/google/connect" } as const;
const PAGE = "/profile/google-calendar";
const CANCELLED = `${PAGE}?connect=cancelled`;
const KEY = randomBytes(32);
const EMAIL = "dana.calendar@example.com";
const ALL = ["tasks", "calendar", "finance", "export"];

const fixtures = new Fixtures();
let fake: FakeGoogle;
let adult: TestMember;
let printed: string[];

beforeAll(async () => {
  requireSupabaseApi();
  fake = await startFakeGoogle();
  const settings: Record<string, string | undefined> = {
    HOMI_ENV: "local",
    NEXT_PUBLIC_APP_URL: APP,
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
    GOOGLE_TOKEN_KEY: KEY.toString("base64"),
    GOOGLE_ACCOUNTS_URL: fake.url,
    GOOGLE_API_URL: fake.url,
  };
  for (const [name, value] of Object.entries(settings)) vi.stubEnv(name, value);
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await fake.close();
  await fixtures.cleanUp();
});

const signIn = (user: SignedInUser | null) => {
  signedIn.user = user as typeof signedIn.user;
  membership.read = async () =>
    user && withUserTransaction(user, (tx) => getCurrentMember(tx), fixtures.db);
};

beforeEach(async () => {
  fake.reset();
  released.features = new Set(ALL);
  // Each test has a house, and an adult who never connected anything.
  adult = await fixtures.houseWithMember("Calendar connect house");
  signIn(adult.user);
  printed = [];
  syncAfter.houses = [];
  for (const level of ["info", "warn", "error"] as const) {
    vi.spyOn(console, level).mockImplementation((...args) => void printed.push(args.join(" ")));
  }
});

type Jar = Record<string, string>;
const requestTo = (address: string, cookies: Jar = {}) =>
  new NextRequest(new URL(address, APP), {
    headers: {
      host: new URL(address, APP).host,
      cookie: Object.entries(cookies)
        .map(([name, value]) => `${name}=${value}`)
        .join("; "),
    },
  });
const cookiesOf = (response: NextResponse): Jar =>
  Object.fromEntries(response.cookies.getAll().map(({ name, value }) => [name, value]));
const locationOf = (response: NextResponse) => new URL(response.headers.get("location")!);
const placeOf = (response: NextResponse) => locationOf(response).href.replace(APP, "");

/** From "Connect" to Google's answer: what the browser brings back. */
async function toGoogleAndBack(
  purpose: keyof typeof START = "calendar",
  answer: Record<string, string> = {},
) {
  const start = await connect(requestTo(START[purpose]));
  expect(start.status).toBe(303);
  const screen = locationOf(start);
  const form = new URLSearchParams({
    answer: "allow",
    files: "1",
    calendar: "1",
    email: EMAIL,
    ...answer,
  });
  // The fake gives what was ticked, so only what was asked for is ticked here.
  form.delete(purpose === "calendar" ? "files" : "calendar");
  for (const name of ["redirect_uri", "state", "code_challenge"]) {
    form.set(name, screen.searchParams.get(name)!);
  }
  const back = await fetch(`${fake.url}/consent?${form}`, { redirect: "manual" });
  return { address: new URL(back.headers.get("location")!), cookies: cookiesOf(start) };
}
/** The whole visit. Returns the page the person ends up on. */
async function visit(purpose: keyof typeof START, answer: Record<string, string> = {}) {
  const { address, cookies } = await toGoogleAndBack(purpose, answer);
  return placeOf(await callback(requestTo(address.href, cookies)));
}

type Row = {
  id: string;
  member_id: string;
  google_email: string;
  ended_reason: string | null;
  secret: Buffer | null;
};
/** Every connection of the house, the oldest first. */
const connectionsOf = async (table: "calendar" | "drive") =>
  (
    await sql<Row>`
      select c.*, t.secret from ${sql.table(`google.${table}_connections`)} c
      left join ${sql.table(`google.${table}_tokens`)} t on t.connection_id = c.id
      where c.house_id = ${adult.houseId}
      order by c.ended_at nulls last, c.created_at`.execute(fixtures.db)
  ).rows;
const tokenOf = (row: Row) =>
  open(row.secret!, KEY, { purpose: "calendar", connectionId: row.id, memberId: row.member_id });

describe("connecting", () => {
  it("013 AC-1.2 agreeing saves one connection with the account's address and an encrypted token", async () => {
    const { address, cookies } = await toGoogleAndBack();
    const response = await callback(requestTo(address.href, cookies));
    expect(response.status).toBe(303);
    expect(placeOf(response)).toBe(PAGE);
    expect(response.cookies.getAll().map(({ value, maxAge }) => [value, maxAge])).toEqual([
      ["", 0],
      ["", 0],
    ]);

    const [connection, ...rest] = await connectionsOf("calendar");
    expect(rest).toEqual([]);
    expect(connection).toMatchObject({
      member_id: adult.memberId,
      google_email: EMAIL,
      ended_reason: null,
    });
    expect(tokenOf(connection!)).toMatch(/^fake-refresh-/);
    expect(connection!.secret!.toString("latin1")).not.toContain("fake-refresh-");
    const { rows } = await sql<{ from: string }>`
      select syncs_from::text as from from google.calendar_connections where id = ${connection!.id}`.execute(
      fixtures.db,
    );
    expect(rows).toEqual([{ from: todayIn("Asia/Jerusalem") }]);
    // Nothing is made in Google before the answer; the first sync starts after it.
    expect(fake.calendars.size).toBe(0);
    expect(syncAfter.houses).toEqual([adult.houseId]);
  });

  it("013 AC-6.4 connecting asks for the calendar permission only, never the Drive one or the other calendars", async () => {
    const { searchParams } = locationOf(await connect(requestTo(START.calendar)));
    expect(searchParams.get("scope")!.split(" ").sort()).toEqual([
      "email",
      "https://www.googleapis.com/auth/calendar.app.created",
      "openid",
    ]);
    expect(searchParams.has("include_granted_scopes")).toBe(false);
    expect(Object.fromEntries(searchParams)).toMatchObject({
      access_type: "offline",
      prompt: "consent select_account",
      redirect_uri: `${APP}/google/callback`,
    });
    // And the export still asks only for its own.
    const drive = locationOf(await connect(requestTo(START.drive))).searchParams.get("scope");
    expect(drive).not.toContain("calendar");
  });

  it("the same account again keeps its connection and calendar, with the new token", async () => {
    await visit("calendar");
    const [before] = await connectionsOf("calendar");
    await sql`update google.calendar_connections
      set calendar_id = 'kept@group.calendar.google.com', failing_since = now(), last_error = 'timeout'
      where id = ${before!.id}`.execute(fixtures.db);

    expect(await visit("calendar", { email: EMAIL.toUpperCase() })).toBe(PAGE);
    const after = await connectionsOf("calendar");
    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({
      id: before!.id,
      calendar_id: "kept@group.calendar.google.com",
      failing_since: null,
      last_error: null,
      ended_reason: null,
    });
    expect(tokenOf(after[0]!)).not.toBe(tokenOf(before!));
  });

  it("another account ends the first connection as replaced, and starts a new one", async () => {
    await visit("calendar");
    syncAfter.removals = 0;
    await visit("calendar", { email: "other.account@example.com" });
    const rows = await connectionsOf("calendar");
    expect(rows.map((row) => [row.google_email, row.ended_reason])).toEqual([
      [EMAIL, "replaced"],
      ["other.account@example.com", null],
    ]);
    expect(tokenOf(rows[1]!)).toMatch(/^fake-refresh-/);
    // The first account's calendar goes, after the answer.
    expect(syncAfter.removals).toBe(1);
  });

  it("two connects at the same moment give one connection, whose token opens", async () => {
    const save = (email: string, refreshToken: string) =>
      withUserTransaction(
        adult.user,
        (tx) => connectCalendar(tx, { email, refreshToken }, KEY),
        fixtures.db,
      );
    await Promise.all([save(EMAIL, "made-up-1"), save(EMAIL, "made-up-2")]);
    const same = await connectionsOf("calendar");
    expect(same).toHaveLength(1);
    expect(tokenOf(same[0]!)).toMatch(/^made-up-[12]$/);

    await Promise.all([save("a@example.com", "made-up-a"), save("b@example.com", "made-up-b")]);
    const active = (await connectionsOf("calendar")).filter((row) => row.ended_reason === null);
    expect(active).toHaveLength(1);
    expect(tokenOf(active[0]!)).toBe(`made-up-${active[0]!.google_email[0]}`);
  });

  it("someone who connects while their house is being deleted is refused", async () => {
    const admin = await fixtures.memberWithLogin(adult.houseId, "admin", "Admin");
    let connecting: Promise<unknown> = Promise.resolve();
    await withUserTransaction(
      admin.user,
      async (tx) => {
        // As deleting a house will do it (T012): first the calendars, then the house.
        await sql`select google.release_house()`.execute(tx);
        connecting = withUserTransaction(
          adult.user,
          (own) => connectCalendar(own, { email: EMAIL, refreshToken: "made-up" }, KEY),
          fixtures.db,
        ).catch((error: unknown) => error);
        // Not over before the house is gone: it waits for this transaction.
        const early = await Promise.race([
          connecting.then(() => "over"),
          new Promise((resolve) => setTimeout(() => resolve("waiting"), 500)),
        ]);
        expect(early).toBe("waiting");
        await deleteHouse(tx, "Calendar connect house");
      },
      fixtures.db,
    );
    expect(await connecting).toEqual(new GoogleError("not_allowed"));
    expect(await connectionsOf("calendar")).toEqual([]);
  });

  it("013 AC-6.5 connecting the calendar leaves the Google Sheets connection as it was, and the other way round", async () => {
    expect(await visit("drive")).toBe("/money/export");
    expect(syncAfter.houses).toEqual([]);
    const drive = await connectionsOf("drive");
    expect(drive).toHaveLength(1);
    expect(await visit("calendar")).toBe(PAGE);
    expect(await connectionsOf("drive")).toEqual(drive);

    const calendar = await connectionsOf("calendar");
    expect(calendar).toHaveLength(1);
    expect(await visit("drive")).toBe("/money/export");
    expect(await connectionsOf("calendar")).toEqual(calendar);
  });
});

describe("refusing", () => {
  const nothingSaved = async () => {
    expect(syncAfter.houses).toEqual([]);
    expect(await connectionsOf("calendar")).toEqual([]);
    expect(await connectionsOf("drive")).toEqual([]);
  };

  it("013 AC-1.3 cancelling, or leaving out the calendar permission, saves nothing", async () => {
    expect(await visit("calendar", { answer: "cancel" })).toBe(CANCELLED);
    expect(fake.calls).toEqual([]);
    expect(await visit("calendar", { calendar: "" })).toBe(CANCELLED);
    await nothingSaved();
    // It can be tried again.
    expect(await visit("calendar")).toBe(PAGE);
  });

  it("013 AC-1.3 a refusal by Google, or too long on its screen, returns to the calendar's screen", async () => {
    fake.failNext({ status: 400, reason: "invalid_grant" });
    expect(await visit("calendar")).toBe(CANCELLED);
    expect(printed.join("\n")).toContain("invalid_grant");

    const { address, cookies } = await toGoogleAndBack();
    const late = signState(
      {
        nonce: cookies["homi-google-nonce"]!,
        memberId: adult.memberId,
        origin: APP,
        purpose: "calendar",
      },
      KEY,
      new Date(Date.now() - 11 * 60_000),
    );
    address.searchParams.set("state", late);
    expect(placeOf(await callback(requestTo(address.href, cookies)))).toBe(CANCELLED);
    await nothingSaved();
  });

  it("013 AC-6.5 a state for the export can't finish a calendar visit, or the reverse", async () => {
    for (const [from, other] of [
      ["calendar", "drive"],
      ["drive", "calendar"],
    ] as const) {
      const mine = await toGoogleAndBack(from);
      const others = await toGoogleAndBack(other);
      // The other visit's state doesn't match this visit's cookies.
      mine.address.searchParams.set("state", others.address.searchParams.get("state")!);
      await callback(requestTo(mine.address.href, mine.cookies));
      await nothingSaved();
      // And with a state made for the other purpose around this visit's own
      // values, Google's answer doesn't hold that permission.
      const forOther = signState(
        {
          nonce: others.cookies["homi-google-nonce"]!,
          memberId: adult.memberId,
          origin: APP,
          purpose: from,
        },
        KEY,
        new Date(),
      );
      others.address.searchParams.set("state", forOther);
      await callback(requestTo(others.address.href, others.cookies));
      await nothingSaved();
    }
  });

  it("013 AC-6.6 a kid, someone without a house and a signed-out caller are refused", async () => {
    const nobody = await fixtures.loginWithoutHouse();
    // A kid has no login today: this is what one would look like.
    const kid = () => {
      membership.read = async () => ({ member: { id: "k", role: "kid" }, house: { id: "h" } });
    };
    for (const become of [kid, () => signIn(nobody), () => signIn(null)]) {
      signIn(adult.user);
      const { address, cookies } = await toGoogleAndBack();
      become();
      expect((await connect(requestTo(START.calendar))).status).toBe(404);
      expect(placeOf(await callback(requestTo(address.href, cookies)))).toBe(CANCELLED);
    }
    await nothingSaved();
    // Nor without the routes in front.
    await expect(
      withUserTransaction(
        nobody,
        (tx) => connectCalendar(tx, { email: EMAIL, refreshToken: "made-up" }, KEY),
        fixtures.db,
      ),
    ).rejects.toEqual(new GoogleError("not_allowed"));
  });

  it("an address that isn't one is refused, without quoting the token", async () => {
    const failure = await withUserTransaction(
      adult.user,
      (tx) => connectCalendar(tx, { email: "someone", refreshToken: "made-up-secret" }, KEY),
      fixtures.db,
    ).catch((error: unknown) => error);
    expect(failure).toEqual(new GoogleError("invalid"));
    await nothingSaved();
  });

  it("013 AC-6.8 with calendar or tasks switched off, a calendar visit is not found, and the export isn't affected", async () => {
    const { address, cookies } = await toGoogleAndBack();
    for (const off of ["calendar", "tasks"]) {
      released.features = new Set(ALL.filter((feature) => feature !== off));
      expect((await connect(requestTo(START.calendar))).status, off).toBe(404);
      expect((await callback(requestTo(address.href, cookies))).status, off).toBe(404);
      expect((await connect(requestTo(START.drive))).status, off).toBe(303);
    }
    await nothingSaved();
    // The other way round: the export's switch isn't the calendar's.
    released.features = new Set(["tasks", "calendar"]);
    expect((await connect(requestTo(START.drive))).status).toBe(404);
    expect(await visit("calendar")).toBe(PAGE);
  });

  it("any other visit is not found", async () => {
    for (const asked of ["for=", "for=drive", "for=photos", "for=calendar&for=calendar"]) {
      expect((await connect(requestTo(`/google/connect?${asked}`))).status, asked).toBe(404);
    }
  });

  it("opened at another address of the app, it's still for the calendar", async () => {
    const elsewhere = await connect(requestTo("http://127.0.0.1:3000/google/connect?for=calendar"));
    expect(placeOf(elsewhere)).toBe(START.calendar);
    expect(elsewhere.cookies.getAll()).toEqual([]);
  });
});
