import { describe, expect, it } from "vitest";
import { EnvError, isProduction, parseEnv } from "./env";

/** A complete, valid set of local settings. All values are fake. */
const valid = {
  HOMI_ENV: "local",
  NEXT_PUBLIC_APP_URL: "http://localhost:3000",
  NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "fake-anon-key",
  DATABASE_URL: "postgresql://fake:fake@127.0.0.1:54322/postgres",
  SUPABASE_SERVICE_ROLE_KEY: "fake-service-role-key",
  JOB_SECRET: "fake-job-secret-that-is-at-least-32-chars",
} as const;

function problemsFor(source: Record<string, string | undefined>): string[] {
  try {
    parseEnv(source);
  } catch (error) {
    if (error instanceof EnvError) return error.problems;
    throw error;
  }
  return [];
}

describe("parseEnv", () => {
  it("AC-7.2 refuses to start without required settings, naming each missing one", () => {
    const problems = problemsFor({});
    const named = problems.map((p) => p.split(":")[0]);
    expect(named).toEqual(
      expect.arrayContaining([
        "HOMI_ENV",
        "NEXT_PUBLIC_SUPABASE_URL",
        "NEXT_PUBLIC_SUPABASE_ANON_KEY",
        "DATABASE_URL",
        "SUPABASE_SERVICE_ROLE_KEY",
        "JOB_SECRET",
        "NEXT_PUBLIC_APP_URL",
      ]),
    );
  });

  it("AC-7.2 error message never contains a setting's value", () => {
    const secret = "this-value-must-not-appear-anywhere";
    try {
      parseEnv({ ...valid, JOB_SECRET: "short", DATABASE_URL: secret, HOMI_ENV: "nope" });
      expect.unreachable("parseEnv should have thrown");
    } catch (error) {
      expect(error).toBeInstanceOf(EnvError);
      expect((error as Error).message).not.toContain(secret);
      expect((error as Error).message).not.toContain("short");
      expect((error as Error).message).not.toContain("nope");
    }
  });

  it("accepts a complete set of local settings", () => {
    const env = parseEnv(valid);
    expect(env.HOMI_ENV).toBe("local");
    expect(env.appUrl).toBe("http://localhost:3000");
  });

  it("refuses to start in production when a test-user password is set", () => {
    const problems = problemsFor({
      ...valid,
      HOMI_ENV: "production",
      TEST_USER_PASSWORD: "anything",
    });
    expect(problems).toEqual([expect.stringMatching(/^TEST_USER_PASSWORD:/)]);
  });

  it("allows a test-user password outside production", () => {
    expect(() => parseEnv({ ...valid, TEST_USER_PASSWORD: "anything" })).not.toThrow();
  });

  it("uses Vercel's address when NEXT_PUBLIC_APP_URL is unset", () => {
    const env = parseEnv({
      ...valid,
      NEXT_PUBLIC_APP_URL: undefined,
      VERCEL_URL: "homi-abc123.vercel.app",
    });
    expect(env.appUrl).toBe("https://homi-abc123.vercel.app");
  });

  it("prefers Vercel's branch address over the deployment's own address", () => {
    // The fixed test address is the `test` branch's address. Invite links must
    // use it, not the one-off deployment address (manual test D1, 2026-12-08).
    const env = parseEnv({
      ...valid,
      NEXT_PUBLIC_APP_URL: undefined,
      VERCEL_URL: "homi-abc123.vercel.app",
      VERCEL_BRANCH_URL: "homi-git-test-scope.vercel.app",
    });
    expect(env.appUrl).toBe("https://homi-git-test-scope.vercel.app");
  });

  it("keeps NEXT_PUBLIC_APP_URL first when Vercel's addresses are also set", () => {
    const env = parseEnv({
      ...valid,
      NEXT_PUBLIC_APP_URL: "https://homi.example.com",
      VERCEL_URL: "homi-abc123.vercel.app",
      VERCEL_BRANCH_URL: "homi-git-main-scope.vercel.app",
    });
    expect(env.appUrl).toBe("https://homi.example.com");
  });

  it("requires an app address when neither NEXT_PUBLIC_APP_URL nor VERCEL_URL is set", () => {
    const problems = problemsFor({ ...valid, NEXT_PUBLIC_APP_URL: undefined });
    expect(problems).toEqual([expect.stringMatching(/^NEXT_PUBLIC_APP_URL:/)]);
  });

  it("rejects an unknown environment name", () => {
    const problems = problemsFor({ ...valid, HOMI_ENV: "staging" });
    expect(problems).toEqual([expect.stringMatching(/^HOMI_ENV:/)]);
  });

  it("rejects a job secret shorter than 32 characters", () => {
    const problems = problemsFor({ ...valid, JOB_SECRET: "too-short" });
    expect(problems).toEqual([expect.stringMatching(/^JOB_SECRET:/)]);
  });
});

describe("isProduction", () => {
  it("AC-7.5 only production counts as production", () => {
    expect(isProduction({ HOMI_ENV: "production" })).toBe(true);
    for (const HOMI_ENV of ["local", "test", undefined]) {
      expect(isProduction({ HOMI_ENV }), String(HOMI_ENV)).toBe(false);
    }
  });
});

describe("HOMI_CONTACT_EMAIL (spec 004)", () => {
  const base = {
    HOMI_ENV: "production",
    NEXT_PUBLIC_APP_URL: "https://example.com",
    NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "fake-anon-key",
    DATABASE_URL: "postgresql://fake:fake@127.0.0.1:54322/postgres",
    SUPABASE_SERVICE_ROLE_KEY: "fake-service-role-key",
    JOB_SECRET: "fake-job-secret-that-is-at-least-32-chars",
  };

  it("004 AC-2.3 the privacy page's contact address is an optional setting", () => {
    expect(parseEnv(base).HOMI_CONTACT_EMAIL).toBeUndefined();
    expect(
      parseEnv({ ...base, HOMI_CONTACT_EMAIL: "contact@example.com" }).HOMI_CONTACT_EMAIL,
    ).toBe("contact@example.com");
    expect(() => parseEnv({ ...base, HOMI_CONTACT_EMAIL: "not-an-email" })).toThrow(
      /HOMI_CONTACT_EMAIL/,
    );
  });
});
