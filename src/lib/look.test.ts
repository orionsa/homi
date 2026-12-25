import { beforeEach, describe, expect, it, vi } from "vitest";

// Server-only code, tested outside Next.js: stand-ins for what it reads.
const isReleased = vi.fn(async (): Promise<boolean> => true);
type Membership = { house: { accentPalette: string; look: string } } | null;
const inNight: Membership = { house: { accentPalette: "rose", look: "night" } };
const getMembership = vi.fn(async (): Promise<Membership> => inNight);
const getSession = vi.fn(async (): Promise<{ id: string } | null> => ({ id: "u1" }));
const readReleaseSwitch = vi.fn(async (): Promise<boolean> => true);
const withVisitorTransaction = vi.fn(async (step: (tx: unknown) => Promise<unknown>) => step("tx"));
const cookie = vi.fn((): { value: string } | undefined => undefined);
const address = vi.fn((): string | null => null);
const error = vi.fn();
vi.mock("@/lib/release", () => ({ isReleased }));
vi.mock("@/lib/auth", () => ({ getMembership, getSession }));
vi.mock("@/lib/release-switches", () => ({ readReleaseSwitch }));
vi.mock("@/lib/db/transaction", () => ({ withVisitorTransaction }));
vi.mock("@/lib/log", () => ({ log: { error } }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: cookie }),
  headers: async () => ({ get: address }),
}));

const { designFor, getDesign } = await import("./look");

const base = {
  production: false,
  preview: {},
  cookie: undefined,
  released: true,
  palette: "rose",
  look: "ocean",
} as const;
const ocean = { kind: "look", look: "ocean" };
const night = { kind: "look", look: "night" };

describe("designFor (contracts/look.md, the table)", () => {
  it("012 AC-4.4 the gallery's address wins over the cookie and the switch, outside production", () => {
    const released = false;
    const cookieValue = "current";
    expect(designFor({ ...base, preview: { look: "night" }, cookie: cookieValue })).toEqual({
      kind: "look",
      look: "night",
    });
    expect(designFor({ ...base, preview: { look: "night" }, released })).toEqual({
      kind: "look",
      look: "night",
    });
    expect(designFor({ ...base, preview: { look: "current", palette: "amber" } })).toEqual({
      kind: "current",
      palette: "amber",
    });
  });

  it("012 AC-6.4 the cookie shows today's design with the house's accent colour; other values don't count", () => {
    expect(designFor({ ...base, cookie: "current" })).toEqual({ kind: "current", palette: "rose" });
    expect(designFor({ ...base, cookie: "night" })).toEqual(ocean);
  });

  it("012 AC-6.1 with the switch off, today's design with the house's accent colour", () => {
    expect(designFor({ ...base, released: false })).toEqual({ kind: "current", palette: "rose" });
    // Without a house, or with an unknown colour: teal, as today.
    for (const palette of [undefined, "purple"]) {
      expect(designFor({ ...base, released: false, palette })).toEqual({
        kind: "current",
        palette: "teal",
      });
    }
  });

  it("012 AC-2.2 with the switch on, a house's pages are in its look, whatever its accent colour", () => {
    for (const production of [false, true]) {
      expect(designFor({ ...base, production })).toEqual(ocean);
      expect(designFor({ ...base, production, look: "night" })).toEqual(night);
    }
  });

  it("012 AC-1.6 without a house, or with a look Homi doesn't know, it's Ocean", () => {
    for (const look of [undefined, "", "sunset"]) {
      expect(designFor({ ...base, look })).toEqual(ocean);
    }
  });

  it("012 AC-6.3 with the switch off, a house's look doesn't show", () => {
    expect(designFor({ ...base, look: "night", released: false })).toEqual({
      kind: "current",
      palette: "rose",
    });
  });

  it("012 AC-6.1 neither the gallery's address nor the cookie counts in production", () => {
    const asked = { preview: { look: "night", palette: "amber" }, cookie: "current" } as const;
    expect(designFor({ ...base, ...asked, production: true })).toEqual(ocean);
    expect(designFor({ ...base, ...asked, production: true, released: false })).toEqual({
      kind: "current",
      palette: "rose",
    });
  });
});

describe("getDesign", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    error.mockClear();
    isReleased.mockReset().mockResolvedValue(true);
    getMembership.mockReset().mockResolvedValue(inNight);
    getSession.mockReset().mockResolvedValue({ id: "u1" });
    readReleaseSwitch.mockReset().mockResolvedValue(true);
    withVisitorTransaction.mockClear();
    cookie.mockReset().mockReturnValue(undefined);
    address.mockReset().mockReturnValue(null);
  });

  it("012 AC-6.1 with the switch off, production shows today's design with the house's accent colour", async () => {
    vi.stubEnv("HOMI_ENV", "production");
    cookie.mockReturnValue({ value: "current" });
    address.mockReturnValue("/dev/ui?look=night");
    const today = { kind: "current", palette: "rose" };

    isReleased.mockResolvedValue(false);
    expect(await getDesign()).toEqual(today);
    expect(isReleased).toHaveBeenCalledWith("look");
    expect(error).not.toHaveBeenCalled();

    isReleased.mockResolvedValue(true);
    expect(await getDesign()).toEqual(night);
    // A member's pages make no transaction of their own for it.
    expect(withVisitorTransaction).not.toHaveBeenCalled();
  });

  it("012 AC-6.2 in production, a visitor's page follows the look switch", async () => {
    vi.stubEnv("HOMI_ENV", "production");
    getSession.mockResolvedValue(null);
    getMembership.mockResolvedValue(null);
    // What isReleased says to everyone signed out: every switch is off.
    isReleased.mockResolvedValue(false);

    expect(await getDesign()).toEqual(ocean);
    expect(withVisitorTransaction).toHaveBeenCalledOnce();
    expect(readReleaseSwitch).toHaveBeenCalledWith("tx", "look");
    readReleaseSwitch.mockResolvedValue(false);
    expect(await getDesign()).toEqual({ kind: "current", palette: "teal" });
    expect(error).not.toHaveBeenCalled();
  });

  it("012 AC-6.2 a visitor's page shows today's design if the switch can't be read", async () => {
    vi.stubEnv("HOMI_ENV", "production");
    getSession.mockResolvedValue(null);
    getMembership.mockResolvedValue(null);
    withVisitorTransaction.mockRejectedValueOnce(new Error("no database"));
    expect(await getDesign()).toEqual({ kind: "current", palette: "teal" });
    expect(error).toHaveBeenCalledOnce();
  });

  it("012 AC-6.2 outside production, a visitor's page is in Ocean without reading the switch", async () => {
    vi.stubEnv("HOMI_ENV", "local");
    getSession.mockResolvedValue(null);
    getMembership.mockResolvedValue(null);
    expect(await getDesign()).toEqual(ocean);
    expect(withVisitorTransaction).not.toHaveBeenCalled();
  });

  it("012 AC-6.1 when the database can't be read, it's today's design in the default colour, and no error", async () => {
    vi.stubEnv("HOMI_ENV", "production");
    // Both come from one read (src/lib/auth.ts), so both fail.
    isReleased.mockRejectedValue(new Error("no database"));
    getMembership.mockRejectedValue(new Error("no database"));
    expect(await getDesign()).toEqual({ kind: "current", palette: "teal" });
    expect(error).toHaveBeenCalledOnce();
  });

  it("outside production, reads the gallery's address first and then the cookie", async () => {
    vi.stubEnv("HOMI_ENV", "local");
    expect(await getDesign()).toEqual(night);
    cookie.mockReturnValue({ value: "current" });
    expect(await getDesign()).toEqual({ kind: "current", palette: "rose" });
    address.mockReturnValue("/dev/ui?look=ocean");
    expect(await getDesign()).toEqual(ocean);
  });
});
