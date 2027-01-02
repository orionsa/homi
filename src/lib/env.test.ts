import { describe, expect, it } from "vitest";
import { EnvError, isProduction, parseEnv, pushKeysWarning } from "./env";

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

/** Push keys shaped like real ones, but made up: they sign nothing. Required in production (spec 008). */
const push = {
  NEXT_PUBLIC_VAPID_PUBLIC_KEY: `B${"A".repeat(86)}`,
  VAPID_PRIVATE_KEY: "A".repeat(43),
  VAPID_SUBJECT: "https://example.com",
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
      ...push,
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
    ...push,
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

describe("push keys (spec 008)", () => {
  const production = {
    ...valid,
    HOMI_ENV: "production",
    NEXT_PUBLIC_APP_URL: "https://example.com",
  };

  it("production without the push keys fails to start, naming the setting", () => {
    for (const HOMI_ENV of ["production", "test"]) {
      const named = problemsFor({ ...production, HOMI_ENV }).map((p) => p.split(":")[0]);
      expect(named, HOMI_ENV).toEqual([
        "NEXT_PUBLIC_VAPID_PUBLIC_KEY",
        "VAPID_PRIVATE_KEY",
        "VAPID_SUBJECT",
      ]);
    }
    expect(() => parseEnv({ ...production, ...push })).not.toThrow();
  });

  it("is optional locally, with a warning, but all three or none", () => {
    expect(() => parseEnv(valid)).not.toThrow();
    expect(pushKeysWarning(valid)).toMatch(/npm run vapid-keys/);
    expect(pushKeysWarning({ ...valid, ...push })).toBeNull();
    expect(problemsFor({ ...valid, VAPID_PRIVATE_KEY: push.VAPID_PRIVATE_KEY })).toEqual([
      expect.stringMatching(/^NEXT_PUBLIC_VAPID_PUBLIC_KEY:/),
      expect.stringMatching(/^VAPID_SUBJECT:/),
    ]);
  });

  it("refuses keys of the wrong shape and a subject that isn't https, without printing them", () => {
    const problems = problemsFor({
      ...production,
      NEXT_PUBLIC_VAPID_PUBLIC_KEY: "not-a-key",
      VAPID_PRIVATE_KEY: "secret-looking-value",
      VAPID_SUBJECT: "http://example.com",
    });
    expect(problems.map((p) => p.split(":")[0])).toEqual([
      "NEXT_PUBLIC_VAPID_PUBLIC_KEY",
      "VAPID_PRIVATE_KEY",
      "VAPID_SUBJECT",
    ]);
    expect(problems.join("\n")).not.toContain("secret-looking-value");
  });
});

describe("Google settings (spec 011)", () => {
  // Made here, so nothing in the source looks like a real key.
  const key = Buffer.alloc(32, 7).toString("base64");
  const google = {
    GOOGLE_DRIVE_CLIENT_ID: "fake-client-id",
    GOOGLE_DRIVE_CLIENT_SECRET: "fake-client-secret",
    GOOGLE_TOKEN_KEY: key,
  };
  const fake = {
    GOOGLE_ACCOUNTS_URL: "http://127.0.0.1:3010",
    GOOGLE_API_URL: "http://127.0.0.1:3010",
  };
  const live = (HOMI_ENV: string) => ({ ...valid, ...push, HOMI_ENV });
  const namesOf = (problems: string[]) => problems.map((problem) => problem.split(":")[0]);

  it.each(["local", "test", "production"])("%s starts without them, or with all three", (name) => {
    expect(problemsFor(live(name))).toEqual([]);
    expect(problemsFor({ ...live(name), ...google })).toEqual([]);
    // Cleared rather than removed.
    const empty = Object.fromEntries(Object.keys({ ...google, ...fake }).map((each) => [each, ""]));
    expect(problemsFor({ ...live(name), ...empty })).toEqual([]);
  });

  it("refuses some of them without the others, naming what's missing", () => {
    expect(namesOf(problemsFor({ ...valid, GOOGLE_DRIVE_CLIENT_ID: "fake-client-id" }))).toEqual([
      "GOOGLE_DRIVE_CLIENT_SECRET",
      "GOOGLE_TOKEN_KEY",
    ]);
  });

  it("refuses a token key that isn't 32 bytes, without printing it", () => {
    const short = Buffer.alloc(16, 7).toString("base64");
    const problems = problemsFor({ ...valid, ...google, GOOGLE_TOKEN_KEY: short });
    expect(namesOf(problems)).toEqual(["GOOGLE_TOKEN_KEY"]);
    expect(problems.join()).not.toContain(short);
  });

  it("the fake Google is for local runs only, with both its addresses", () => {
    expect(problemsFor({ ...valid, ...google, ...fake })).toEqual([]);
    for (const name of ["test", "production"]) {
      const problems = problemsFor({ ...live(name), ...google, ...fake });
      expect(namesOf(problems)).toEqual(["GOOGLE_ACCOUNTS_URL", "GOOGLE_API_URL"]);
      expect(problems.join()).not.toContain("3010");
    }
    expect(namesOf(problemsFor({ ...valid, GOOGLE_API_URL: "http://127.0.0.1:3010" }))).toEqual([
      "GOOGLE_ACCOUNTS_URL",
    ]);
  });
});

describe("assistant settings (spec 016)", () => {
  // Made here, so nothing in the source looks like a real key.
  const assistant = {
    TELEGRAM_BOT_TOKEN: `12345678:${"Ab3-xyz_".repeat(5)}`,
    TELEGRAM_BOT_USERNAME: "homi_made_up_bot",
    TELEGRAM_WEBHOOK_SECRET: "made-up-".repeat(8),
    AI_BASE_URL: "https://ai.example.com/v1/",
    AI_API_KEY: "made-up-key",
    AI_MODEL: "made-up-model",
    AI_PROVIDER_NAME: "Made up",
  };
  const live = (HOMI_ENV: string) => ({ ...valid, ...push, HOMI_ENV });
  const namesOf = (problems: string[]) => problems.map((problem) => problem.split(":")[0]);

  it.each(["local", "test", "production"])(
    "016 FR-014 %s starts without them, or with all seven",
    (name) => {
      expect(problemsFor({ ...live(name), ...assistant })).toEqual([]);
      const empty = Object.fromEntries(
        [...Object.keys(assistant), "TELEGRAM_API_URL"].map((each) => [each, ""]),
      );
      expect(problemsFor({ ...live(name), ...empty })).toEqual([]);
    },
  );

  it("016 FR-014 refuses some of them without the others, naming what's missing, never a value", () => {
    for (const name of Object.keys(assistant)) {
      const problems = problemsFor({ ...valid, ...assistant, [name]: "" });
      expect(namesOf(problems)).toEqual([name]);
      for (const value of Object.values(assistant)) expect(problems.join()).not.toContain(value);
    }
  });

  it("016 FR-014 the fake Telegram is for local runs only", () => {
    const fake = { ...assistant, TELEGRAM_API_URL: "http://127.0.0.1:3011" };
    expect(problemsFor({ ...valid, ...fake })).toEqual([]);
    for (const name of ["test", "production"]) {
      expect(namesOf(problemsFor({ ...live(name), ...fake }))).toContain("TELEGRAM_API_URL");
    }
  });
});
