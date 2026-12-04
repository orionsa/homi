/**
 * CI only: gives the seed and the sign-in check the hosted `homi-test`
 * project's settings (spec 001, T024).
 *
 * Asks Supabase's Management API, with the SUPABASE_ACCESS_TOKEN secret, for
 * the project's API keys and its pooler address, then builds the settings the
 * seed reads. The database password comes from SUPABASE_TEST_DB_PASSWORD. So
 * no extra copies of these secrets are kept in GitHub.
 *
 * Each secret is first marked (::add-mask::) so GitHub hides it if anything
 * ever prints it, then the settings are written to the file named by
 * GITHUB_ENV for the job's later steps. Refuses to run against production.
 *
 * Usage in CI: node scripts/test-project-settings.ts
 * Written in plain TypeScript that Node 24 runs directly (no build step).
 */
import { appendFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { z } from "zod";

import { githubEnvLines, PUBLIC_SETTINGS } from "./ci-app-settings.ts";

const apiKeysSchema = z.array(
  z.object({
    name: z.string(),
    type: z.string().nullish(),
    api_key: z.string().nullish(),
  }),
);
export type ApiKey = z.infer<typeof apiKeysSchema>[number];

const poolerSchema = z.array(
  z.object({
    database_type: z.string(),
    db_user: z.string(),
    db_host: z.string(),
    db_port: z.number(),
    db_name: z.string(),
  }),
);
export type PoolerConfig = z.infer<typeof poolerSchema>[number];

/** A key of the new kind (publishable / secret), else its legacy name (anon / service_role). */
function pickKey(keys: ApiKey[], type: string, legacyName: string): string {
  const key =
    keys.find((k) => k.type === type && k.api_key) ??
    keys.find((k) => k.type === "legacy" && k.name === legacyName && k.api_key);
  if (!key?.api_key) throw new Error(`The test project has no ${type} API key.`);
  return key.api_key;
}

/** The seed's settings for the hosted test project. */
export function testProjectSettings(
  ref: string,
  dbPassword: string,
  keys: ApiKey[],
  poolers: PoolerConfig[],
): Record<string, string> {
  const pooler = poolers.find((p) => p.database_type === "PRIMARY");
  if (!pooler) throw new Error("The test project has no pooler address for its main database.");
  const user = encodeURIComponent(pooler.db_user);
  const password = encodeURIComponent(dbPassword);
  return {
    HOMI_ENV: "test",
    NEXT_PUBLIC_SUPABASE_URL: `https://${ref}.supabase.co`,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: pickKey(keys, "publishable", "anon"),
    SUPABASE_SERVICE_ROLE_KEY: pickKey(keys, "secret", "service_role"),
    DATABASE_URL: `postgresql://${user}:${password}@${pooler.db_host}:${pooler.db_port}/${pooler.db_name}`,
  };
}

/** Names the missing settings; refuses if the "test" project is actually production. */
export function readInputs(env: Record<string, string | undefined>): {
  token: string;
  ref: string;
  dbPassword: string;
} {
  const names = [
    "SUPABASE_ACCESS_TOKEN",
    "SUPABASE_TEST_PROJECT_REF",
    "SUPABASE_TEST_DB_PASSWORD",
  ] as const;
  const missing = names.filter((name) => !env[name]);
  if (missing.length > 0) {
    throw new Error(`Missing GitHub secrets or variables: ${missing.join(", ")}.`);
  }
  if (env.SUPABASE_TEST_PROJECT_REF === env.SUPABASE_PROD_PROJECT_REF) {
    throw new Error("SUPABASE_TEST_PROJECT_REF is the production project. Refusing to seed it.");
  }
  return {
    token: env.SUPABASE_ACCESS_TOKEN as string,
    ref: env.SUPABASE_TEST_PROJECT_REF as string,
    dbPassword: env.SUPABASE_TEST_DB_PASSWORD as string,
  };
}

async function managementGet<T>(path: string, token: string, schema: z.ZodType<T>): Promise<T> {
  const response = await fetch(`https://api.supabase.com${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) {
    // The body isn't printed: it could echo a key.
    throw new Error(
      `Supabase Management API ${path.split("?")[0]} answered ${response.status}. ` +
        "If it's 401, the SUPABASE_ACCESS_TOKEN secret has expired or been revoked.",
    );
  }
  return schema.parse(await response.json());
}

async function main(): Promise<void> {
  const envFile = process.env.GITHUB_ENV;
  if (!envFile)
    throw new Error("GITHUB_ENV isn't set: this script only runs inside GitHub Actions.");
  const { token, ref, dbPassword } = readInputs(process.env);

  const keys = await managementGet(
    `/v1/projects/${ref}/api-keys?reveal=true`,
    token,
    apiKeysSchema,
  );
  const poolers = await managementGet(
    `/v1/projects/${ref}/config/database/pooler`,
    token,
    poolerSchema,
  );
  const settings = testProjectSettings(ref, dbPassword, keys, poolers);

  for (const [name, value] of Object.entries(settings)) {
    if (!PUBLIC_SETTINGS.has(name)) console.log(`::add-mask::${value}`);
  }
  appendFileSync(envFile, githubEnvLines(settings));
  console.log(`Test project settings ready: ${Object.keys(settings).join(", ")}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error: unknown) => {
    console.error(
      error instanceof Error ? error.message : "Couldn't read the test project's settings.",
    );
    process.exitCode = 1;
  });
}
