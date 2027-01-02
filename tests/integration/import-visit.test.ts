import { randomBytes } from "node:crypto";

import { sql } from "kysely";
import { NextRequest, type NextResponse } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from "vitest";

import { withUserTransaction, type SignedInUser } from "@/lib/db/transaction";
import { openVisit, signState } from "@/modules/google";
import { getCurrentMember } from "@/modules/identity";

import { startFakeGoogle, type FakeGoogle } from "../fakes/google-server";
import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

/**
 * Choosing a spreadsheet to import, on the server (spec 015, T001): the two
 * real route handlers, the local database, and the fake Google. Only who's
 * signed in and the release switches are stand-ins. What every kind of visit
 * shares is tested in google-connect.test.ts.
 */

const signedIn = vi.hoisted(() => ({ user: null as { id: string; email: string } | null }));
const released = vi.hoisted(() => ({ features: new Set<string>() }));
const membership = vi.hoisted(() => ({ read: async (): Promise<unknown> => null }));
vi.mock("@/lib/auth", () => ({
  getSession: async () => signedIn.user,
  getMembership: () => membership.read(),
}));
vi.mock("@/lib/release", () => ({
  isReleased: async (feature: string) => released.features.has(feature),
}));

const { GET: connect } = await import("@/app/google/connect/route");
const { GET: callback } = await import("@/app/google/callback/route");

const APP = "http://localhost:3000";
const TEST_HOST = "homi-git-test-somescope.vercel.app";
const PREVIEW = "https://homi-git-some-branch-somescope.vercel.app";
const KEY = randomBytes(32);
const COOKIE = "homi-import-visit";
const CANCELLED = `${APP}/money/import?connect=cancelled`;

const fixtures = new Fixtures();
let fake: FakeGoogle;
let adult: TestMember;
let sheet: string;
let printed: string[];

beforeAll(async () => {
  requireSupabaseApi();
  fake = await startFakeGoogle();
  adult = await fixtures.houseWithMember("Import house");
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await fake.close();
  await fixtures.cleanUp();
});

function setSettings(settings: Record<string, string | undefined> = {}): void {
  vi.unstubAllEnvs();
  const base: Record<string, string | undefined> = {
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
  for (const [name, value] of Object.entries({ ...base, ...settings })) vi.stubEnv(name, value);
}

const signIn = (user: SignedInUser | null) => {
  signedIn.user = user as typeof signedIn.user;
  membership.read = async () =>
    user && withUserTransaction(user, (tx) => getCurrentMember(tx), fixtures.db);
};

const addSheet = () =>
  fake.addSpreadsheet({
    owner: "dana.drive@example.com",
    title: "Old money 2026",
    tabs: [{ title: "January 2026" }],
  });

beforeEach(() => {
  setSettings();
  fake.reset();
  sheet = addSheet();
  released.features = new Set(["finance", "import"]);
  signIn(adult.user);
  printed = [];
  for (const level of ["info", "warn", "error"] as const) {
    vi.spyOn(console, level).mockImplementation((...args) => void printed.push(args.join(" ")));
  }
});

type Jar = Record<string, string>;
const requestTo = (address: string, cookies: Jar = {}) =>
  new NextRequest(address, {
    headers: {
      host: new URL(address).host,
      cookie: Object.entries(cookies)
        .map(([name, value]) => `${name}=${value}`)
        .join("; "),
    },
  });
const locationOf = (response: NextResponse) => response.headers.get("location")!;
const start = () => connect(requestTo(`${APP}/google/connect?for=import`));

/** From "Choose a spreadsheet" to Google's answer: what the browser brings back. */
async function toGoogleAndBack(files: string[] = [sheet], more: Record<string, string> = {}) {
  const first = await start();
  expect(first.status).toBe(303);
  const screen = new URL(locationOf(first));
  const page = await fetch(screen);
  // The fake is as strict as Google about what the chooser takes.
  expect(page.status).toBe(200);
  const form = new URLSearchParams({ answer: "choose", ...more });
  for (const file of files) form.append("file", file);
  for (const name of ["redirect_uri", "state", "code_challenge"]) {
    form.set(name, screen.searchParams.get(name)!);
  }
  const back = await fetch(`${fake.url}/consent?${form}`, { redirect: "manual" });
  const cookies: Jar = Object.fromEntries(
    first.cookies.getAll().map(({ name, value }) => [name, value]),
  );
  return { address: new URL(back.headers.get("location")!), cookies };
}

function expectRefused(response: NextResponse, { unused = true } = {}) {
  expect(locationOf(response)).toBe(CANCELLED);
  expect(response.cookies.get(COOKIE)).toBeUndefined();
  if (unused) expect(fake.calls).toEqual([]);
}

/** Every google row of the house: an import may not touch one. */
const googleRows = async () =>
  (
    await sql`select
      (select json_agg(c) from google.drive_connections c where house_id = ${adult.houseId}) as connections,
      (select json_agg(s) from google.spreadsheets s where house_id = ${adult.houseId}) as spreadsheets,
      (select json_agg(r) from google.export_runs r where house_id = ${adult.houseId}) as runs`.execute(
      fixtures.db,
    )
  ).rows;

describe("choosing a spreadsheet", () => {
  it("015 AC-1.1 the chosen file's access goes into the adult's own cookie, and nothing is saved", async () => {
    const before = await googleRows();
    const { address, cookies } = await toGoogleAndBack();
    const response = await callback(requestTo(address.href, cookies));

    expect(locationOf(response)).toBe(`${APP}/money/import/new`);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const cookie = response.cookies.get(COOKIE)!;
    expect(cookie).toMatchObject({
      path: "/money/import",
      httpOnly: true,
      sameSite: "lax",
      maxAge: 50 * 60,
      secure: false,
    });
    const now = new Date();
    expect(openVisit(cookie.value, { memberId: adult.memberId, now }, KEY)).toEqual({
      accessToken: expect.stringMatching(/^fake-access-/),
      fileId: sheet,
    });
    // The two values of the round trip are cleared.
    for (const name of Object.keys(cookies)) expect(response.cookies.get(name)?.maxAge).toBe(0);
    expect(await googleRows()).toEqual(before);
  });

  it("015 AC-1.1 with the export connected, its connection is as it was", async () => {
    await sql`insert into google.drive_connections (house_id, member_id, google_email)
      values (${adult.houseId}, ${adult.memberId}, 'dana.drive@example.com')`.execute(fixtures.db);
    const before = await googleRows();
    const { address, cookies } = await toGoogleAndBack();
    const response = await callback(requestTo(address.href, cookies));
    expect(locationOf(response)).toBe(`${APP}/money/import/new`);
    expect(await googleRows()).toEqual(before);
  });

  it("cancelling, choosing nothing, two files or no permission gives no access", async () => {
    const cancelled = await toGoogleAndBack([], { answer: "cancel" });
    expectRefused(await callback(requestTo(cancelled.address.href, cancelled.cookies)));
    const nothing = await toGoogleAndBack([]);
    expectRefused(await callback(requestTo(nothing.address.href, nothing.cookies)));
    const two = await toGoogleAndBack([sheet, addSheet()]);
    expectRefused(await callback(requestTo(two.address.href, two.cookies)));
    const unticked = await toGoogleAndBack([sheet], { files: "0" });
    expectRefused(await callback(requestTo(unticked.address.href, unticked.cookies)), {
      unused: false,
    });
  });

  it("another visit's cookies, an old or changed state, and a used code are refused", async () => {
    const { address, cookies } = await toGoogleAndBack();
    expectRefused(await callback(requestTo(address.href)));
    const other = await toGoogleAndBack();
    expectRefused(await callback(requestTo(address.href, other.cookies)));
    const old = new URL(address);
    old.searchParams.set(
      "state",
      signState(
        {
          nonce: cookies["homi-google-nonce"]!,
          memberId: adult.memberId,
          origin: APP,
          purpose: "import",
        },
        KEY,
        new Date(Date.now() - 11 * 60_000),
      ),
    );
    expectRefused(await callback(requestTo(old.href, cookies)));

    await callback(requestTo(address.href, cookies));
    expectRefused(await callback(requestTo(address.href, cookies)), { unused: false });
  });

  it("015 AC-7.1 only an adult of the house can start or open an import", async () => {
    const nobody = await fixtures.loginWithoutHouse();
    const other = await fixtures.memberWithLogin(adult.houseId, "adult", "Other adult");
    // A kid has no login today: this is what one would look like.
    const kid = () => {
      membership.read = async () => ({ member: { id: "k", role: "kid" }, house: { id: "h" } });
    };
    for (const become of [kid, () => signIn(nobody), () => signIn(null)]) {
      signIn(adult.user);
      const { address, cookies } = await toGoogleAndBack();
      become();
      expect((await start()).status).toBe(404);
      expectRefused(await callback(requestTo(address.href, cookies)));
    }
    // Another adult who signs in meanwhile can't finish it.
    signIn(adult.user);
    const { address, cookies } = await toGoogleAndBack();
    signIn(other.user);
    expectRefused(await callback(requestTo(address.href, cookies)));
  });

  it("with the import or money switched off, both addresses are not found", async () => {
    const { address, cookies } = await toGoogleAndBack();
    for (const features of [["finance", "export"], ["import"]]) {
      released.features = new Set(features);
      expect((await start()).status).toBe(404);
      expect((await callback(requestTo(address.href, cookies))).status).toBe(404);
    }
    for (const asked of ["for=photos", "for=import&for=calendar", "for="]) {
      released.features = new Set(["finance", "import", "export", "tasks", "calendar"]);
      expect((await connect(requestTo(`${APP}/google/connect?${asked}`))).status).toBe(404);
    }
  });

  it("the code, the access and the file are never logged", async () => {
    fake.failNext({ status: 400, reason: "invalid_grant" });
    for (let turn = 0; turn < 2; turn++) {
      const { address, cookies } = await toGoogleAndBack();
      await callback(requestTo(address.href, cookies));
      const log = printed.join("\n");
      expect(log).toContain("invalid_grant");
      for (const secret of [...address.searchParams.values(), ...Object.values(cookies)]) {
        expect(log).not.toContain(secret);
      }
      expect(log).not.toContain("fake-access-");
    }
  });

  it("a preview's answer is passed on whole, the chosen file included", async () => {
    setSettings({
      HOMI_ENV: "test",
      NEXT_PUBLIC_APP_URL: undefined,
      VERCEL_BRANCH_URL: TEST_HOST,
      VERCEL_URL: TEST_HOST,
      NEXT_PUBLIC_VAPID_PUBLIC_KEY: `B${"A".repeat(86)}`,
      VAPID_PRIVATE_KEY: "A".repeat(43),
      VAPID_SUBJECT: `https://${TEST_HOST}`,
      GOOGLE_ACCOUNTS_URL: undefined,
      GOOGLE_API_URL: undefined,
    });
    signIn(null);
    const state = signState(
      { nonce: "n".repeat(43), memberId: "m", origin: PREVIEW, purpose: "import" },
      KEY,
      new Date(),
    );
    const search = `?code=some-code&state=${state}&picked_file_ids=${sheet}`;
    const response = await callback(requestTo(`https://${TEST_HOST}/google/callback${search}`));
    expect(locationOf(response)).toBe(`${PREVIEW}/google/callback${search}`);
  });
});
