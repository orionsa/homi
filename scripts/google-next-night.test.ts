import { describe, expect, it } from "vitest";

import { localDatabase } from "./google-next-night.ts";

describe("google:next-night", () => {
  const local = "postgresql://postgres@127.0.0.1:54322/postgres";

  it("works on the local database", () => {
    expect(localDatabase({ HOMI_ENV: "local", DATABASE_URL: local })).toEqual(new URL(local));
  });

  it("refuses any other database, and any other environment", () => {
    const elsewhere = "postgresql://postgres@db.example.com:6543/postgres";
    for (const env of [
      { HOMI_ENV: "local", DATABASE_URL: elsewhere },
      { HOMI_ENV: "test", DATABASE_URL: local },
      { HOMI_ENV: "production", DATABASE_URL: local },
      { DATABASE_URL: local },
    ]) {
      expect(localDatabase(env)).toMatch(/only works on the local database/);
    }
    expect(localDatabase({ HOMI_ENV: "local" })).toMatch(/DATABASE_URL is missing/);
  });
});
