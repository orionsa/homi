import { sql } from "kysely";
import type { ReactNode } from "react";
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from "vitest";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 012, T014 (AC-6.6; research R4, R10): every trip to the database costs
// a screen time, so the new look must not add any. This runs a screen's own
// server code against the real database, in both designs, and counts its
// transactions. Speed itself is timed by hand (quickstart, scenario 5).

/** What Next.js and React give a request, stood in for: they only work inside the app. */
const request = vi.hoisted(() => ({
  user: null as { id: string; email?: string | null } | null,
  cookie: undefined as string | undefined,
  /** What `cache` has kept for this request. */
  kept: new Map<unknown, Map<string, unknown>>(),
}));

vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  cache:
    <A extends unknown[], R>(read: (...args: A) => R) =>
    (...args: A): R => {
      const kept = request.kept.get(read) ?? new Map<string, unknown>();
      request.kept.set(read, kept);
      const key = JSON.stringify(args);
      if (!kept.has(key)) kept.set(key, read(...args));
      return kept.get(key) as R;
    },
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => (request.cookie ? { value: request.cookie } : undefined),
    getAll: () => [],
  }),
  headers: async () => ({ get: () => null }),
}));
// The app's connection and settings: the tests' own local database.
vi.mock("@/lib/db/client", async (original) => {
  const { createDb } = await original<typeof import("@/lib/db/client")>();
  const db = createDb({ connectionString: inject("databaseUrl") });
  return { createDb, getDb: () => db };
});
vi.mock("@/lib/env", async (original) => ({
  ...(await original<typeof import("@/lib/env")>()),
  parseEnv: () => ({ HOMI_ENV: process.env.HOMI_ENV ?? "local" }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: {
      getUser: async () => ({
        data: { user: request.user && { ...request.user, user_metadata: {} } },
        error: null,
      }),
    },
  }),
}));
vi.mock("next-intl/server", () => {
  const words = Object.assign((key: string) => key, { rich: (key: string) => key });
  return { getTranslations: async () => words, getLocale: async () => "en" };
});
vi.mock("next/font/google", () => {
  const font = () => ({ variable: "", className: "", style: {} });
  return { Google_Sans: font, Noto_Sans: font, Noto_Sans_Hebrew: font };
});

const { getDb } = await import("@/lib/db/client");
const { default: RootLayout, generateViewport } = await import("@/app/layout");
const { default: ShellLayout } = await import("@/app/(app)/(shell)/layout");
const { default: TodayPage } = await import("@/app/(app)/(shell)/page");
const { default: MoneyPage } = await import("@/app/(app)/(shell)/money/page");
const { default: TasksPage } = await import("@/app/(app)/(shell)/tasks/page");
const { default: EventsPage } = await import("@/app/(app)/(shell)/events/page");
const { default: DocumentsPage } = await import("@/app/(app)/(shell)/documents/page");
const { default: ListPage } = await import("@/app/(app)/(shell)/shopping/lists/[id]/page");
const { default: HouseSettingsPage } = await import("@/app/(app)/(shell)/settings/house/page");

const AsyncFunction = (async () => {}).constructor;

/**
 * Runs the server components inside what a page returned, as Next.js would.
 * Only async ones can read the database; how many there were is returned.
 */
async function runInside(node: unknown): Promise<number> {
  if (Array.isArray(node)) {
    let ran = 0;
    for (const each of node) ran += await runInside(each);
    return ran;
  }
  if (typeof node !== "object" || node === null || !("props" in node)) return 0;
  const { type, props } = node as { type: unknown; props: Record<string, unknown> };
  if (type instanceof AsyncFunction) {
    return 1 + (await runInside(await (type as (props: unknown) => Promise<unknown>)(props)));
  }
  return runInside(Object.values(props));
}

/** Everything the server does for one screen; the answer is how many transactions it took. */
async function transactionsFor(screen: () => ReactNode | Promise<ReactNode>, member = true) {
  request.kept.clear();
  const transaction = vi.spyOn(getDb(), "transaction");
  try {
    await generateViewport();
    await RootLayout({ children: null });
    if (member) await ShellLayout({ children: null });
    await runInside(await screen());
    return transaction.mock.calls.length;
  } finally {
    transaction.mockRestore();
  }
}

const fixtures = new Fixtures();
let member: TestMember;
let listId: string;
const none = Promise.resolve({});
const noFilters = Promise.resolve({ type: undefined, member: undefined, car: undefined });

beforeAll(async () => {
  requireSupabaseApi();
  member = await fixtures.moneyHouse("Look transactions");
  await sql`select shopping.add_main_list(${member.houseId}::uuid, null)`.execute(fixtures.db);
  const { rows } = await sql<{ id: string }>`
    select id from shopping.lists where house_id = ${member.houseId} and is_main`.execute(
    fixtures.db,
  );
  listId = rows[0]!.id;
});
afterAll(async () => {
  await getDb().destroy();
  await fixtures.cleanUp();
});
beforeEach(() => {
  vi.stubEnv("HOMI_ENV", "local");
  request.user = null;
  request.cookie = undefined;
});

describe("database trips in the new look (AC-6.6)", () => {
  it("012 AC-6.6 a signed-in screen makes no more database transactions than before", async () => {
    const screens: Record<string, () => Promise<ReactNode>> = {
      today: () => TodayPage(),
      money: () => MoneyPage({ searchParams: none }),
      tasks: () => TasksPage({ searchParams: none }),
      events: () => EventsPage({ searchParams: none }),
      documents: () => DocumentsPage({ searchParams: noFilters }),
      shopping: () => ListPage({ params: Promise.resolve({ id: listId }), searchParams: none }),
      houseSettings: () => HouseSettingsPage(),
    };
    request.user = member.user;
    for (const [name, screen] of Object.entries(screens)) {
      request.cookie = "current";
      const before = await transactionsFor(screen);
      request.cookie = undefined;
      const inLook = await transactionsFor(screen);
      // At least: who's asking, and the frame's two counts.
      expect(before, name).toBeGreaterThanOrEqual(3);
      expect(inLook, name).toBe(before);
    }
  });

  it("012 AC-6.6 in production a visitor's screen makes one, to read the look switch", async () => {
    expect(await transactionsFor(() => null, false)).toBe(0);
    vi.stubEnv("HOMI_ENV", "production");
    expect(await transactionsFor(() => null, false)).toBe(1);
  });
});
