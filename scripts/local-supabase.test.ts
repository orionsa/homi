import { describe, expect, it } from "vitest";

import { codegenArgs } from "./db-types.ts";
import { isLocalDatabaseUrl, parseDbUrl } from "./local-supabase.ts";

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
    expect(pattern).toBe("{platform,identity,tasks,finance,shopping,documents,notifications}.*");
    expect(args).toContain("src/lib/db/types.ts");
  });
});
