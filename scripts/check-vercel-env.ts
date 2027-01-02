/**
 * AC-2.2: previews use the test database, never production data (spec 001, T023).
 *
 * Reads the Homi project's environment variables from Vercel and checks the
 * Preview environment against docs/runbooks/accounts-setup.md, part 4.3:
 * - every setting the app needs is there, and `NEXT_PUBLIC_APP_URL` is unset;
 * - `HOMI_ENV` is `test` and `NEXT_PUBLIC_SUPABASE_URL` is the `homi-test` URL;
 * - no variable is shared between Preview and Production, and none is
 *   overridden for a single branch;
 * - secrets are marked Sensitive, and `TEST_USER_PASSWORD` is never set for
 *   Production.
 *
 * Only the names, types and targets of all variables are listed. The only
 * values read are Preview's `HOMI_ENV` and `NEXT_PUBLIC_SUPABASE_URL`, which
 * aren't secret. Nothing else's value is requested or printed.
 *
 * Usage in CI: VERCEL_READ_TOKEN=… SUPABASE_TEST_PROJECT_REF=… node scripts/check-vercel-env.ts
 * Written in plain TypeScript that Node 24 runs directly (no build step).
 */
import { fileURLToPath } from "node:url";
import { z } from "zod";

import { VERCEL_PROJECT, vercelGet, vercelToken } from "./vercel-api.ts";

/** What the list call tells us about one variable (its value is dropped). */
export type VercelEnv = {
  id: string;
  key: string;
  type: string;
  target: string[];
  gitBranch?: string;
};

/** Settings the app needs on previews (specs/001-foundation/contracts/environment.md). */
export const PREVIEW_REQUIRED = [
  "HOMI_ENV",
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "DATABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "JOB_SECRET",
  "TEST_USER_PASSWORD",
  // Spec 008: the push keys (docs/runbooks/push-keys.md).
  "NEXT_PUBLIC_VAPID_PUBLIC_KEY",
  "VAPID_PRIVATE_KEY",
  "VAPID_SUBJECT",
] as const;

/** Secret settings: must be marked Sensitive, so they can never be read back. */
export const SECRETS = new Set([
  "DATABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "JOB_SECRET",
  "TEST_USER_PASSWORD",
  "VAPID_PRIVATE_KEY",
  // Spec 011: optional, so not in PREVIEW_REQUIRED, but secret once set.
  "GOOGLE_DRIVE_CLIENT_SECRET",
  "GOOGLE_TOKEN_KEY",
  // Spec 016: the same.
  "TELEGRAM_BOT_TOKEN",
  "TELEGRAM_WEBHOOK_SECRET",
  "AI_API_KEY",
]);

/** The only values this check reads. Neither is secret. */
export const READABLE = ["HOMI_ENV", "NEXT_PUBLIC_SUPABASE_URL"] as const;
export type ReadableKey = (typeof READABLE)[number];

const isPreview = (env: VercelEnv) => env.target.includes("preview");
const isProduction = (env: VercelEnv) => env.target.includes("production");

/** The Preview variables whose values the check needs, if they can be read. */
export function valuesToRead(envs: VercelEnv[]): { key: ReadableKey; id: string }[] {
  return READABLE.flatMap((key) => {
    const env = envs.find((e) => e.key === key && isPreview(e) && !e.gitBranch);
    return env && env.type !== "sensitive" ? [{ key, id: env.id }] : [];
  });
}

/** Every problem found, as a sentence the product owner can act on. Empty means fine. */
export function checkVercelEnv(
  envs: VercelEnv[],
  values: Partial<Record<ReadableKey, string>>,
  testProjectRef: string,
): string[] {
  const problems: string[] = [];
  const preview = envs.filter((e) => isPreview(e) && !e.gitBranch);

  for (const key of PREVIEW_REQUIRED) {
    if (!preview.some((e) => e.key === key)) problems.push(`${key} isn't set for Preview.`);
  }
  if (preview.some((e) => e.key === "NEXT_PUBLIC_APP_URL")) {
    problems.push(
      "NEXT_PUBLIC_APP_URL is set for Preview. Leave it unset: previews use their own address.",
    );
  }

  for (const env of envs) {
    if (env.gitBranch) {
      problems.push(
        `${env.key} has a value for branch "${env.gitBranch}" only. Remove branch-specific values.`,
      );
    }
    if (isPreview(env) && isProduction(env)) {
      problems.push(
        `${env.key} is shared by Preview and Production. Add it twice, once per environment.`,
      );
    }
    if (SECRETS.has(env.key) && env.type !== "sensitive") {
      problems.push(`${env.key} isn't marked Sensitive (${env.target.join(", ")}).`);
    }
    if (env.key === "TEST_USER_PASSWORD" && isProduction(env)) {
      problems.push("TEST_USER_PASSWORD is set for Production. It must never be.");
    }
  }

  for (const key of READABLE) {
    const env = preview.find((e) => e.key === key);
    if (env?.type === "sensitive") {
      problems.push(
        `${key} is marked Sensitive for Preview, so it can't be checked. It's not secret.`,
      );
    }
  }

  const testUrl = `https://${testProjectRef}.supabase.co`;
  if (values.HOMI_ENV !== undefined && values.HOMI_ENV !== "test") {
    problems.push(`HOMI_ENV for Preview is "${values.HOMI_ENV}"; it must be "test".`);
  }
  const url = values.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/+$/, "");
  if (url !== undefined && url !== testUrl) {
    problems.push(`NEXT_PUBLIC_SUPABASE_URL for Preview isn't the homi-test URL (${testUrl}).`);
  }

  return problems;
}

const listSchema = z.object({
  envs: z.array(
    z.object({
      id: z.string(),
      key: z.string(),
      type: z.string(),
      target: z
        .union([z.string(), z.array(z.string())])
        .optional()
        .transform((t) => (t === undefined ? [] : Array.isArray(t) ? t : [t])),
      gitBranch: z.string().optional(),
    }),
  ),
});

const valueSchema = z.object({ value: z.string(), decrypted: z.boolean().optional() });

async function main(): Promise<void> {
  const token = vercelToken();
  const testProjectRef = process.env.SUPABASE_TEST_PROJECT_REF;
  if (!testProjectRef) {
    throw new Error("SUPABASE_TEST_PROJECT_REF isn't set (a GitHub Actions variable).");
  }

  const { envs } = await vercelGet(`/v10/projects/${VERCEL_PROJECT}/env`, token, listSchema);

  const values: Partial<Record<ReadableKey, string>> = {};
  for (const { key, id } of valuesToRead(envs)) {
    const env = await vercelGet(`/v1/projects/${VERCEL_PROJECT}/env/${id}`, token, valueSchema);
    if (env.decrypted === false) {
      throw new Error(`Vercel didn't return a readable value for ${key}.`);
    }
    values[key] = env.value;
  }

  const problems = checkVercelEnv(envs, values, testProjectRef);
  if (problems.length > 0) {
    console.error("The Vercel Preview settings need fixing (accounts-setup.md, part 4.3):");
    for (const problem of problems) console.error(`  - ${problem}`);
    console.error("After fixing them, redeploy the preview and re-run this check.");
    process.exitCode = 1;
    return;
  }
  console.log(
    `Preview settings are correct: HOMI_ENV is test, the database is homi-test, ` +
      `and ${PREVIEW_REQUIRED.length} settings are present.`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : "The check failed.");
    process.exitCode = 1;
  });
}
