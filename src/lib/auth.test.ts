import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Spec 006, T006 (research R2, step 2): the person's membership and every
 * release switch are read in one transaction, once per request.
 *
 * Server-only code, tested outside Next.js: stand-ins for what it imports.
 * React's `cache` keeps a value for one request in the app; outside a request
 * it keeps nothing, so the stand-in here keeps values until the test resets it.
 */
const cached: Array<{ result?: Promise<unknown> }> = [];
vi.mock("react", () => ({
  cache: <T>(fn: () => Promise<T>) => {
    const slot: { result?: Promise<unknown> } = {};
    cached.push(slot);
    return () => (slot.result ??= fn()) as Promise<T>;
  },
}));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/photos/storage", () => ({ googlePictureUrl: vi.fn() }));

const signedIn = { value: true };
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: {
      getUser: async () =>
        signedIn.value
          ? { data: { user: { id: "u1", email: "a@example.com" } }, error: null }
          : { data: { user: null }, error: null },
    },
  }),
}));

const withUserTransaction = vi.fn(async (_user: unknown, step: (tx: unknown) => Promise<unknown>) =>
  step({}),
);
vi.mock("@/lib/db/transaction", () => ({ withUserTransaction }));

const membership = { member: { id: "m1" }, house: { id: "h1" } };
const getCurrentMember = vi.fn(async () => membership);
vi.mock("@/modules/identity", () => ({ getCurrentMember }));

const readReleaseSwitches = vi.fn(async () => new Map([["tasks", true]]));
vi.mock("@/lib/release-switches", () => ({ NO_SWITCHES: new Map(), readReleaseSwitches }));

const { getMembership, getReleaseSwitches } = await import("./auth");

beforeEach(() => {
  for (const slot of cached) delete slot.result;
  vi.clearAllMocks();
  signedIn.value = true;
});

describe("what every page reads (spec 006, T006)", () => {
  it("006 T006 membership and every switch come from one transaction, once per request", async () => {
    expect(await getMembership()).toBe(membership);
    expect((await getReleaseSwitches()).get("tasks")).toBe(true);
    expect(await getMembership()).toBe(membership);

    expect(withUserTransaction).toHaveBeenCalledTimes(1);
    expect(getCurrentMember).toHaveBeenCalledTimes(1);
    expect(readReleaseSwitches).toHaveBeenCalledTimes(1);
  });

  it("006 T006 signed out: no membership, every switch off, no transaction", async () => {
    signedIn.value = false;
    expect(await getMembership()).toBeNull();
    expect((await getReleaseSwitches()).size).toBe(0);
    expect(withUserTransaction).not.toHaveBeenCalled();
  });
});
