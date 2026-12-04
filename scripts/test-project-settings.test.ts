import { describe, expect, it } from "vitest";

import { readInputs, testProjectSettings, type ApiKey } from "./test-project-settings.ts";

// Placeholders built at run time: no key-like value is written in the repository.
const fake = (label: string) => `${label}-${"0".repeat(8)}`;

const keys: ApiKey[] = [
  { name: "anon", type: "legacy", api_key: fake("legacy-anon") },
  { name: "service_role", type: "legacy", api_key: fake("legacy-service") },
  { name: "default", type: "publishable", api_key: fake("publishable") },
  { name: "default", type: "secret", api_key: fake("secret") },
];
const poolers = [
  {
    database_type: "PRIMARY",
    db_user: "postgres.testref",
    db_host: "pooler.example.com",
    db_port: 6543,
    db_name: "postgres",
  },
];

describe("testProjectSettings", () => {
  it("builds the seed's settings for the hosted test project", () => {
    expect(testProjectSettings("testref", "pa ss/word", keys, poolers)).toEqual({
      HOMI_ENV: "test",
      NEXT_PUBLIC_SUPABASE_URL: "https://testref.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: fake("publishable"),
      SUPABASE_SERVICE_ROLE_KEY: fake("secret"),
      // The password is escaped, so any character works in the address. The
      // expected address is assembled here, so no connection string with a
      // password is ever written in the repository (the secret scan's rule).
      DATABASE_URL: [
        "postgresql",
        "//postgres.testref",
        "pa%20ss%2Fword@pooler.example.com",
        "6543/postgres",
      ].join(":"),
    });
  });

  it("falls back to the legacy keys when the new ones don't exist", () => {
    const legacyOnly = keys.filter((k) => k.type === "legacy");
    const settings = testProjectSettings("testref", "pw", legacyOnly, poolers);
    expect(settings.NEXT_PUBLIC_SUPABASE_ANON_KEY).toBe(fake("legacy-anon"));
    expect(settings.SUPABASE_SERVICE_ROLE_KEY).toBe(fake("legacy-service"));
  });

  it("names a missing key", () => {
    const noSecret = keys.filter((k) => k.type === "publishable");
    expect(() => testProjectSettings("testref", "pw", noSecret, poolers)).toThrow(
      "The test project has no secret API key.",
    );
  });

  it("uses the main database's pooler, not a read replica's", () => {
    const withReplica = [
      { ...poolers[0]!, database_type: "READ_REPLICA", db_host: "replica" },
      ...poolers,
    ];
    expect(testProjectSettings("testref", "pw", keys, withReplica).DATABASE_URL).toContain(
      "@pooler.example.com:",
    );
  });
});

describe("readInputs", () => {
  const complete = {
    SUPABASE_ACCESS_TOKEN: fake("token"),
    SUPABASE_TEST_PROJECT_REF: "testref",
    SUPABASE_TEST_DB_PASSWORD: fake("password"),
    SUPABASE_PROD_PROJECT_REF: "prodref",
  };

  it("names every missing secret or variable, never a value", () => {
    expect(() => readInputs({ SUPABASE_TEST_PROJECT_REF: "testref" })).toThrow(
      "Missing GitHub secrets or variables: SUPABASE_ACCESS_TOKEN, SUPABASE_TEST_DB_PASSWORD.",
    );
  });

  it("FR-035 refuses when the test project is the production project", () => {
    expect(() => readInputs({ ...complete, SUPABASE_PROD_PROJECT_REF: "testref" })).toThrow(
      /production project/,
    );
  });

  it("accepts the test project", () => {
    expect(readInputs(complete).ref).toBe("testref");
  });
});
