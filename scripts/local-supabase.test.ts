import { describe, expect, it } from "vitest";

import { githubEnvLines, PUBLIC_SETTINGS } from "./ci-app-settings.ts";
import { codegenArgs } from "./db-types.ts";
import { isLocalDatabaseUrl, localAppSettings, parseDbUrl, parseStatus } from "./local-supabase.ts";

describe("local Supabase helpers", () => {
  it("reads DB_URL from `supabase status -o env` output", () => {
    const output = [
      'API_URL="http://127.0.0.1:54321"',
      'DB_URL="postgresql://someone@127.0.0.1:54322/postgres"',
      'STUDIO_URL="http://127.0.0.1:54323"',
    ].join("\n");
    expect(parseDbUrl(output)).toBe("postgresql://someone@127.0.0.1:54322/postgres");
  });

  it("returns nothing when DB_URL is missing", () => {
    expect(parseDbUrl('API_URL="http://127.0.0.1:54321"')).toBeUndefined();
    expect(parseDbUrl("")).toBeUndefined();
  });

  it("accepts only databases on this computer", () => {
    expect(isLocalDatabaseUrl("postgresql://someone@127.0.0.1:54322/postgres")).toBe(true);
    expect(isLocalDatabaseUrl("postgresql://someone@localhost:54322/postgres")).toBe(true);
    expect(isLocalDatabaseUrl("postgresql://someone@db.example.com:6543/postgres")).toBe(false);
    expect(isLocalDatabaseUrl("not a url")).toBe(false);
  });

  it("generates types for Homi's schemas only", () => {
    const args = codegenArgs();
    const pattern = args[args.indexOf("--include-pattern") + 1];
    expect(pattern).toBe(
      "{platform,identity,tasks,finance,shopping,documents,notifications,google,assistant}.*",
    );
    expect(args).toContain("src/lib/db/types.ts");
  });

  it("turns local Supabase's status into the app's settings", () => {
    const status = parseStatus(
      [
        'API_URL="http://127.0.0.1:54321"',
        'ANON_KEY="fake-anon"',
        'SERVICE_ROLE_KEY="fake-service"',
        'DB_URL="postgresql://someone@127.0.0.1:54322/postgres"',
      ].join("\n"),
    );
    expect(localAppSettings(status, "fake-job-secret")).toEqual({
      HOMI_ENV: "local",
      NEXT_PUBLIC_APP_URL: "http://localhost:3000",
      NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "fake-anon",
      DATABASE_URL: "postgresql://someone@127.0.0.1:54322/postgres",
      SUPABASE_SERVICE_ROLE_KEY: "fake-service",
      JOB_SECRET: "fake-job-secret",
    });
  });

  it("names what's missing when only the database is running", () => {
    const status = { DB_URL: "postgresql://someone@127.0.0.1:54322/postgres" };
    expect(() => localAppSettings(status, "x")).toThrow(
      "Local Supabase is missing API_URL, ANON_KEY, SERVICE_ROLE_KEY",
    );
  });

  it("writes settings as NAME=value lines and hides every secret one", () => {
    expect(githubEnvLines({ A: "1", B: "two" })).toBe("A=1\nB=two\n");
    expect(PUBLIC_SETTINGS.has("SUPABASE_SERVICE_ROLE_KEY")).toBe(false);
    expect(PUBLIC_SETTINGS.has("DATABASE_URL")).toBe(false);
    expect(PUBLIC_SETTINGS.has("JOB_SECRET")).toBe(false);
  });
});
