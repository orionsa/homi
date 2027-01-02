import { describe, expect, it } from "vitest";

import { parseEnv } from "../src/lib/env.ts";
import {
  envFileContent,
  generateSecret,
  mergeLocalSettings,
  withFakeAssistant,
  withFakeGoogle,
} from "./setup-local.ts";

describe("setup-local", () => {
  const fromSupabase = { HOMI_ENV: "local", DATABASE_URL: "postgresql://local" };

  it("generates a password and job secret on the first run", () => {
    let n = 0;
    const settings = mergeLocalSettings({}, fromSupabase, () => `generated-${++n}`);
    expect(settings).toEqual({
      HOMI_ENV: "local",
      DATABASE_URL: "postgresql://local",
      JOB_SECRET: "generated-1",
      TEST_USER_PASSWORD: "generated-2",
    });
  });

  it("keeps the existing password, job secret and extra lines, and refreshes Supabase's values", () => {
    const settings = mergeLocalSettings(
      { TEST_USER_PASSWORD: "kept", JOB_SECRET: "kept-too", DATABASE_URL: "old", MY_EXTRA: "x" },
      fromSupabase,
      () => "never-used",
    );
    expect(settings).toEqual({
      TEST_USER_PASSWORD: "kept",
      JOB_SECRET: "kept-too",
      DATABASE_URL: "postgresql://local",
      MY_EXTRA: "x",
      HOMI_ENV: "local",
    });
  });

  it("points the export at the fake Google, and keeps Google settings already there (spec 011)", () => {
    const added = withFakeGoogle(
      { HOMI_ENV: "local", GOOGLE_TOKEN_KEY: "" },
      () => "made-secret",
      () => "made-key",
    );
    expect(added).toEqual({
      HOMI_ENV: "local",
      GOOGLE_DRIVE_CLIENT_ID: "fake-google",
      GOOGLE_DRIVE_CLIENT_SECRET: "made-secret",
      GOOGLE_TOKEN_KEY: "made-key",
      GOOGLE_ACCOUNTS_URL: "http://127.0.0.1:3010",
      GOOGLE_API_URL: "http://127.0.0.1:3010",
    });
    // A second run, or real ones: nothing changes.
    const never = () => expect.unreachable("nothing should be made");
    expect(withFakeGoogle(added, never, never)).toBe(added);
    const real = { GOOGLE_DRIVE_CLIENT_ID: "mine" };
    expect(withFakeGoogle(real, never, never)).toBe(real);
  });

  it("016 FR-014 adds the fake Telegram and AI, and never touches real ones", () => {
    const added = withFakeAssistant({ HOMI_ENV: "local", AI_API_KEY: "" }, generateSecret);
    // What the app itself asks of them.
    expect(() =>
      parseEnv({
        ...added,
        NEXT_PUBLIC_APP_URL: "http://localhost:3000",
        NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
        NEXT_PUBLIC_SUPABASE_ANON_KEY: "made-up",
        SUPABASE_SERVICE_ROLE_KEY: "made-up",
        DATABASE_URL: "postgresql://local",
        JOB_SECRET: generateSecret(),
      }),
    ).not.toThrow();
    expect(added.TELEGRAM_API_URL).toBe("http://127.0.0.1:3011");
    const never = () => expect.unreachable("nothing should be made");
    expect(withFakeAssistant(added, never)).toBe(added);
    const real = { AI_API_KEY: "mine" };
    expect(withFakeAssistant(real, never)).toBe(real);
  });

  it("writes NAME=value lines under a do-not-commit note", () => {
    const content = envFileContent({ A: "1", B: "two" });
    expect(content).toMatch(/^# Written by `npm run setup:local`/);
    expect(content).toContain("Never commit this file.");
    expect(content.endsWith("A=1\nB=two\n")).toBe(true);
  });

  it("generates long, env-file-safe secrets", () => {
    const secret = generateSecret();
    expect(secret).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(generateSecret()).not.toBe(secret);
  });
});
