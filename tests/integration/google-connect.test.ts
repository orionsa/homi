import { randomBytes } from "node:crypto";

import { sql } from "kysely";
import { NextRequest, type NextResponse } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from "vitest";

import { withUserTransaction, type SignedInUser } from "@/lib/db/transaction";
import { getCurrentMember } from "@/modules/identity";
import { open } from "@/modules/google/rules/token-crypto";
import { signState } from "@/modules/google";

import { startFakeGoogle, type FakeGoogle } from "../fakes/google-server";
import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

/**
 * Connecting Google Drive on the server (spec 011, T006; contracts/routes.md):
 * the two real route handlers, the local database, and the fake Google. Only
 * who's signed in and the release switches are stand-ins.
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
const PREVIEW_HOST = "homi-git-some-branch-somescope.vercel.app";
const KEY = randomBytes(32);
const EMAIL = "dana.drive@example.com";
const CANCELLED = "/money/export?connect=cancelled";

const fixtures = new Fixtures();
let fake: FakeGoogle;
let adult: TestMember;
let printed: string[];

beforeAll(async () => {
  requireSupabaseApi();
  fake = await startFakeGoogle();
  adult = await fixtures.houseWithMember("Connect house");
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await fake.close();
  await fixtures.cleanUp();
});

function setSettings(settings: Record<string, string | undefined>): void {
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
/** A deployment on Vercel: https, push keys, and never the fake Google. */
const onVercel = (HOMI_ENV: "test" | "production", host: string) => ({
  HOMI_ENV,
  NEXT_PUBLIC_APP_URL: HOMI_ENV === "production" ? `https://${host}` : undefined,
  VERCEL_BRANCH_URL: host,
  VERCEL_URL: host,
  NEXT_PUBLIC_VAPID_PUBLIC_KEY: `B${"A".repeat(86)}`,
  VAPID_PRIVATE_KEY: "A".repeat(43),
  VAPID_SUBJECT: `https://${HOMI_ENV === "test" ? TEST_HOST : host}`,
  GOOGLE_ACCOUNTS_URL: undefined,
  GOOGLE_API_URL: undefined,
});

const signIn = (user: SignedInUser | null) => {
  signedIn.user = user as typeof signedIn.user;
  membership.read = async () =>
    user && withUserTransaction(user, (tx) => getCurrentMember(tx), fixtures.db);
};

beforeEach(async () => {
  setSettings({});
  fake.reset();
  released.features = new Set(["finance", "export"]);
  signIn(adult.user);
  printed = [];
  for (const level of ["info", "warn", "error"] as const) {
    vi.spyOn(console, level).mockImplementation((...args) => void printed.push(args.join(" ")));
  }
  // Each test starts without a connection.
  await sql`update google.spreadsheets set keep_up_to_date = false where house_id = ${adult.houseId}`.execute(
    fixtures.db,
  );
  await sql`update google.drive_connections set ended_at = now(), ended_reason = 'disconnected'
    where house_id = ${adult.houseId} and ended_at is null`.execute(fixtures.db);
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
const cookiesOf = (response: NextResponse): Jar =>
  Object.fromEntries(response.cookies.getAll().map(({ name, value }) => [name, value]));
const locationOf = (response: NextResponse) => new URL(response.headers.get("location")!);

/** From "Connect" to Google's answer: what the browser brings back. */
async function toGoogleAndBack(
  answer: Record<string, string> = { answer: "allow", files: "1", email: EMAIL },
) {
  const start = await connect(requestTo(`${APP}/google/connect`));
  expect(start.status).toBe(303);
  const screen = locationOf(start);
  const page = await fetch(screen);
  expect(page.status).toBe(200);
  const form = new URLSearchParams(answer);
  for (const name of ["redirect_uri", "state", "code_challenge"]) {
    form.set(name, screen.searchParams.get(name)!);
  }
  const back = await fetch(`${fake.url}/consent?${form}`, { redirect: "manual" });
  return { address: new URL(back.headers.get("location")!), cookies: cookiesOf(start), screen };
}

const activeConnections = async () =>
  (
    await sql<{ id: string; member_id: string; google_email: string; secret: Buffer | null }>`
      select c.id, c.member_id, c.google_email, t.secret from google.drive_connections c
      left join google.drive_tokens t on t.connection_id = c.id
      where c.house_id = ${adult.houseId} and c.ended_at is null`.execute(fixtures.db)
  ).rows;

/** Refused: back on the export screen, nothing saved, and Google's code never used if `unused`. */
async function expectRefused(response: NextResponse, { unused = true } = {}) {
  expect(locationOf(response).href).toBe(`${APP}${CANCELLED}`);
  expect(await activeConnections()).toEqual([]);
  if (unused) expect(fake.calls).toEqual([]);
}

describe("connecting", () => {
  it("011 AC-1.2 agreeing saves the connection, its address and an encrypted token", async () => {
    const { address, cookies } = await toGoogleAndBack();
    const response = await callback(requestTo(address.href, cookies));

    expect(response.status).toBe(303);
    expect(locationOf(response).href).toBe(`${APP}/money/export`);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    // Both cookies are cleared.
    expect(response.cookies.getAll().map(({ value, maxAge }) => [value, maxAge])).toEqual([
      ["", 0],
      ["", 0],
    ]);

    const [connection, ...rest] = await activeConnections();
    expect(rest).toEqual([]);
    expect(connection).toMatchObject({ member_id: adult.memberId, google_email: EMAIL });
    const token = open(connection!.secret!, KEY, {
      purpose: "drive",
      connectionId: connection!.id,
      memberId: adult.memberId,
    });
    expect(token).toMatch(/^fake-refresh-/);
    expect(connection!.secret!.toString("latin1")).not.toContain(token);
  });

  it("011 AC-6.2 Google is asked only for the files Homi creates and the account's address", async () => {
    const { searchParams } = locationOf(await connect(requestTo(`${APP}/google/connect`)));
    expect(searchParams.get("scope")!.split(" ").sort()).toEqual([
      "email",
      "https://www.googleapis.com/auth/drive.file",
      "openid",
    ]);
    expect(Object.fromEntries(searchParams)).toMatchObject({
      response_type: "code",
      access_type: "offline",
      prompt: "consent select_account",
      code_challenge_method: "S256",
      redirect_uri: `${APP}/google/callback`,
    });
  });

  it("the two cookies are for the callback alone, for ten minutes, and hidden from scripts", async () => {
    const start = await connect(requestTo(`${APP}/google/connect`));
    expect(start.headers.get("Cache-Control")).toBe("no-store");
    expect(start.cookies.getAll()).toHaveLength(2);
    for (const cookie of start.cookies.getAll()) {
      expect(cookie).toMatchObject({
        path: "/google/callback",
        httpOnly: true,
        sameSite: "lax",
        maxAge: 600,
        secure: false,
      });
      // Neither value is told to Google: only a hash of one, and one inside `state`.
      expect(locationOf(start).href).not.toContain(cookie.value);
    }
    setSettings(onVercel("production", "homi.example"));
    const live = await connect(requestTo("https://homi.example/google/connect"));
    expect(live.cookies.getAll().every((cookie) => cookie.secure)).toBe(true);
    expect(locationOf(live).origin).toBe("https://accounts.google.com");
  });

  it("connecting again ends the old connection, forgets its token and stops its kept spreadsheet", async () => {
    const first = await toGoogleAndBack();
    await callback(requestTo(first.address.href, first.cookies));
    const [old] = await activeConnections();
    await sql`insert into google.spreadsheets
      (house_id, member_id, connection_id, google_file_id, language, keep_up_to_date)
      values (${adult.houseId}, ${adult.memberId}, ${old!.id}, ${"f".repeat(30)}, 'he', true)`.execute(
      fixtures.db,
    );

    const again = await toGoogleAndBack({ answer: "allow", files: "1", email: "new@example.com" });
    await callback(requestTo(again.address.href, again.cookies));
    const now = await activeConnections();
    expect(now.map((each) => each.google_email)).toEqual(["new@example.com"]);
    const { rows } = await sql<{ reason: string; secret: Buffer | null; kept: boolean }>`
      select c.ended_reason as reason, t.secret, s.keep_up_to_date as kept
      from google.drive_connections c
      join google.drive_tokens t on t.connection_id = c.id
      join google.spreadsheets s on s.connection_id = c.id
      where c.id = ${old!.id}`.execute(fixtures.db);
    expect(rows).toEqual([{ reason: "disconnected", secret: null, kept: false }]);
  });
});

describe("refusing", () => {
  it("011 AC-1.3 cancelling, or leaving out the Drive permission, saves nothing", async () => {
    const cancelled = await toGoogleAndBack({ answer: "cancel" });
    expect(cancelled.address.searchParams.get("error")).toBe("access_denied");
    await expectRefused(await callback(requestTo(cancelled.address.href, cancelled.cookies)));

    const unticked = await toGoogleAndBack({ answer: "allow", email: EMAIL });
    await expectRefused(await callback(requestTo(unticked.address.href, unticked.cookies)), {
      unused: false,
    });
  });

  it("cancelling a second connect keeps the first", async () => {
    const first = await toGoogleAndBack();
    await callback(requestTo(first.address.href, first.cookies));
    const before = await activeConnections();
    const cancelled = await toGoogleAndBack({ answer: "cancel" });
    await callback(requestTo(cancelled.address.href, cancelled.cookies));
    expect(await activeConnections()).toEqual(before);
  });

  it("011 AC-1.3 a wrong, missing or swapped cookie is refused", async () => {
    const { address, cookies } = await toGoogleAndBack();
    const someoneElses = await toGoogleAndBack();
    const wrong: Jar[] = [
      {},
      someoneElses.cookies,
      { ...cookies, "homi-google-nonce": "x".repeat(43) },
      { "homi-google-nonce": cookies["homi-google-nonce"]! },
    ];
    for (const jar of wrong) await expectRefused(await callback(requestTo(address.href, jar)));
    // The right nonce with another verifier: Google itself refuses it.
    await expectRefused(
      await callback(
        requestTo(address.href, { ...cookies, "homi-google-verifier": "y".repeat(43) }),
      ),
      { unused: false },
    );
  });

  it("011 AC-1.3 a changed, missing or expired state is refused", async () => {
    const { address, cookies } = await toGoogleAndBack();
    const nonce = cookies["homi-google-nonce"]!;
    const old = new Date(Date.now() - 11 * 60_000);
    const states = [
      `${address.searchParams.get("state")}x`,
      "",
      signState({ nonce, memberId: adult.memberId, origin: APP, purpose: "drive" }, KEY, old),
      signState(
        { nonce, memberId: adult.memberId, origin: APP, purpose: "drive" },
        randomBytes(32),
        new Date(),
      ),
      signState(
        { nonce, memberId: adult.memberId, origin: "https://elsewhere.example", purpose: "drive" },
        KEY,
        new Date(),
      ),
    ];
    for (const state of states) {
      address.searchParams.set("state", state);
      await expectRefused(await callback(requestTo(address.href, cookies)));
    }
  });

  it("011 AC-1.3 a second use of the same answer changes nothing", async () => {
    const { address, cookies } = await toGoogleAndBack();
    await callback(requestTo(address.href, cookies));
    const before = await activeConnections();
    expect(before).toHaveLength(1);
    const again = await callback(requestTo(address.href, cookies));
    expect(locationOf(again).href).toBe(`${APP}${CANCELLED}`);
    expect(await activeConnections()).toEqual(before);
  });

  it("someone else who signs in to Homi meanwhile can't finish it", async () => {
    const other = await fixtures.memberWithLogin(adult.houseId, "adult", "Other adult");
    const { address, cookies } = await toGoogleAndBack();
    signIn(other.user);
    await expectRefused(await callback(requestTo(address.href, cookies)));
  });

  it("011 AC-6.1 a kid, someone without a house and a signed-out visitor can't start or finish", async () => {
    const nobody = await fixtures.loginWithoutHouse();
    // A kid has no login today: this is what one would look like.
    const kid = () => {
      membership.read = async () => ({ member: { id: "k", role: "kid" }, house: { id: "h" } });
    };
    for (const become of [kid, () => signIn(nobody), () => signIn(null)]) {
      signIn(adult.user);
      const { address, cookies } = await toGoogleAndBack();
      become();
      expect((await connect(requestTo(`${APP}/google/connect`))).status).toBe(404);
      await expectRefused(await callback(requestTo(address.href, cookies)));
    }
  });

  it("011 AC-6.7 with the export or money switched off, both addresses are not found", async () => {
    const { address, cookies } = await toGoogleAndBack();
    for (const features of [["finance"], ["export"]]) {
      released.features = new Set(features);
      expect((await connect(requestTo(`${APP}/google/connect`))).status).toBe(404);
      expect((await callback(requestTo(address.href, cookies))).status).toBe(404);
    }
    expect(await activeConnections()).toEqual([]);
  });

  it("without the Google settings, both addresses are not found", async () => {
    setSettings({
      GOOGLE_DRIVE_CLIENT_ID: undefined,
      GOOGLE_DRIVE_CLIENT_SECRET: undefined,
      GOOGLE_TOKEN_KEY: undefined,
      GOOGLE_ACCOUNTS_URL: undefined,
      GOOGLE_API_URL: undefined,
    });
    expect((await connect(requestTo(`${APP}/google/connect`))).status).toBe(404);
    expect((await callback(requestTo(`${APP}/google/callback?code=x&state=y`))).status).toBe(404);
  });

  it("011 AC-6.6 the code, the state and the tokens are never logged", async () => {
    fake.failNext({ status: 400, reason: "invalid_grant" });
    const { address, cookies } = await toGoogleAndBack();
    await callback(requestTo(address.href, cookies));
    const good = await toGoogleAndBack();
    await callback(requestTo(good.address.href, good.cookies));
    const log = printed.join("\n");
    // The refusal is logged, by its short code only.
    expect(log).toContain("invalid_grant");
    const secrets = [address, good.address].flatMap(({ searchParams }) => [
      ...searchParams.values(),
    ]);
    for (const secret of [...secrets, ...Object.values(cookies), EMAIL, "fake-refresh-"]) {
      expect(log).not.toContain(secret);
    }
  });
});

describe("previews", () => {
  const onPreview = `https://${PREVIEW_HOST}`;
  const stateFor = (origin: string) =>
    signState({ nonce: "n".repeat(43), memberId: "m", origin, purpose: "drive" }, KEY, new Date());
  const answerFor = (host: string, origin: string) =>
    requestTo(`https://${host}/google/callback?code=some-code&state=${stateFor(origin)}&scope=a+b`);

  it("a preview asks Google to answer at the fixed test address", async () => {
    setSettings(onVercel("test", PREVIEW_HOST));
    const start = await connect(requestTo(`${onPreview}/google/connect`));
    expect(locationOf(start).searchParams.get("redirect_uri")).toBe(
      `https://${TEST_HOST}/google/callback`,
    );
    // Opened at the deployment's own address: first over to the branch's.
    const elsewhere = await connect(requestTo("https://homi-abc123.vercel.app/google/connect"));
    expect(locationOf(elsewhere).href).toBe(`${onPreview}/google/connect`);
    expect(elsewhere.cookies.getAll()).toEqual([]);
  });

  it("a preview that doesn't know the fixed test address can't connect", async () => {
    setSettings({ ...onVercel("test", PREVIEW_HOST), VAPID_SUBJECT: "https://homi.example" });
    expect((await connect(requestTo(`${onPreview}/google/connect`))).status).toBe(404);
    expect(printed.join()).toContain("VAPID_SUBJECT");
  });

  it("the fixed test address passes an answer on unchanged, with nobody signed in", async () => {
    setSettings(onVercel("test", TEST_HOST));
    signIn(null);
    const request = answerFor(TEST_HOST, onPreview);
    const response = await callback(request);
    expect(response.status).toBe(303);
    const target = locationOf(response);
    expect(target.origin + target.pathname).toBe(`${onPreview}/google/callback`);
    expect(target.search).toBe(request.nextUrl.search);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("it passes nothing on to any other address, nor with a state it didn't sign", async () => {
    setSettings(onVercel("test", TEST_HOST));
    const refusedAt = `https://${TEST_HOST}${CANCELLED}`;
    for (const origin of [
      "https://elsewhere.example",
      "https://homi-git-some-branch-otherscope.vercel.app",
      "https://other-git-some-branch-somescope.vercel.app",
      `http://${PREVIEW_HOST}`,
    ]) {
      expect(locationOf(await callback(answerFor(TEST_HOST, origin))).href).toBe(refusedAt);
    }
    const forged = signState(
      { nonce: "n".repeat(43), memberId: "m", origin: onPreview, purpose: "drive" },
      randomBytes(32),
      new Date(),
    );
    const request = requestTo(`https://${TEST_HOST}/google/callback?code=c&state=${forged}`);
    expect(locationOf(await callback(request)).href).toBe(refusedAt);
  });

  it("production, another preview and a local run never pass an answer on", async () => {
    const another = "homi-git-another-somescope.vercel.app";
    for (const [settings, host] of [
      [onVercel("production", "homi.example"), "homi.example"],
      // Even if production were given the test branch's address.
      [{ ...onVercel("production", "homi.example"), VERCEL_BRANCH_URL: TEST_HOST }, "homi.example"],
      [onVercel("test", another), another],
    ] as const) {
      setSettings(settings);
      expect(locationOf(await callback(answerFor(host, onPreview))).href).toBe(
        `https://${host}${CANCELLED}`,
      );
    }
    setSettings({});
    const local = requestTo(`${APP}/google/callback?code=c&state=${stateFor(onPreview)}`);
    expect(locationOf(await callback(local)).href).toBe(`${APP}${CANCELLED}`);
  });
});
