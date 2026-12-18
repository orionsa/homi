import { describe, expect, it, vi } from "vitest";

// Server-only code, tested outside Next.js: stand-ins for what it imports.
vi.mock("server-only", () => ({}));
const getReleaseSwitches = vi.fn(async () => new Map([["tasks", true]]));
vi.mock("@/lib/auth", () => ({ getReleaseSwitches }));
vi.mock("@/lib/env", () => ({ parseEnv: () => ({ HOMI_ENV: "production" }) }));
vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));

const { isReleased, requireReleased } = await import("./release");

/** A stand-in for platform.release_switches: switches that are on in production. */
function context(homiEnv: "local" | "test" | "production", on: string[] = []) {
  const readSwitch = vi.fn(async (feature: string) => on.includes(feature));
  return { homiEnv, readSwitch };
}

describe("isReleased", () => {
  it("AC-7.6 unreleased feature is hidden in production", async () => {
    const production = context("production");
    expect(await isReleased("foundation", production)).toBe(false);
    expect(production.readSwitch).toHaveBeenCalledWith("foundation");
  });

  it("AC-7.6 released feature is shown in production", async () => {
    expect(await isReleased("foundation", context("production", ["foundation"]))).toBe(true);
  });

  it("AC-7.6 every feature is on locally and on previews, without reading the table", async () => {
    for (const homiEnv of ["local", "test"] as const) {
      const other = context(homiEnv);
      expect(await isReleased("foundation", other)).toBe(true);
      expect(other.readSwitch).not.toHaveBeenCalled();
    }
  });

  it("AC-7.6 flipping the switch takes effect on the next request", async () => {
    const on: string[] = [];
    const production = context("production", on);
    expect(await isReleased("foundation", production)).toBe(false);
    on.push("foundation");
    expect(await isReleased("foundation", production)).toBe(true);
  });
});

describe("requireReleased", () => {
  it("AC-7.6 gated page is not found while its feature is off in production", async () => {
    await expect(requireReleased("foundation", context("production"))).rejects.toThrow(
      "NEXT_NOT_FOUND",
    );
  });

  it("AC-7.6 gated page opens when its feature is on, or outside production", async () => {
    await expect(
      requireReleased("foundation", context("production", ["foundation"])),
    ).resolves.toBeUndefined();
    await expect(requireReleased("foundation", context("test"))).resolves.toBeUndefined();
  });
});

describe("the request's switches (spec 006, T006)", () => {
  it("006 T006 in production, isReleased answers from the switches read once for the request", async () => {
    getReleaseSwitches.mockClear();
    expect(await isReleased("tasks")).toBe(true);
    // No row read for it: a switch that isn't in the table counts as off.
    expect(await isReleased("shopping")).toBe(false);
    expect(getReleaseSwitches).toHaveBeenCalledTimes(2);
  });
});
