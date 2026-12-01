/**
 * CI only: gives the app its settings from the local Supabase running inside
 * the GitHub Actions runner (spec 001, T008).
 *
 * Writes each setting to the file named by GITHUB_ENV, which makes it
 * available to the job's later steps. Every value is first marked as secret
 * (::add-mask::), so GitHub hides it if anything ever prints it. The values
 * are throwaway: they exist only in that runner's local Supabase.
 *
 * Usage (in a workflow, after `supabase start`): node scripts/ci-app-settings.ts
 * Written in plain TypeScript that Node 24 runs directly (no build step).
 */
import { randomBytes } from "node:crypto";
import { appendFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { localAppSettings, localStatus } from "./local-supabase.ts";

/** Settings that aren't secret. Every other value is hidden in GitHub's logs. */
export const PUBLIC_SETTINGS = new Set([
  "HOMI_ENV",
  "NEXT_PUBLIC_APP_URL",
  "NEXT_PUBLIC_SUPABASE_URL",
]);

/** The GITHUB_ENV file content: NAME=value lines. */
export function githubEnvLines(settings: Record<string, string>): string {
  return Object.entries(settings)
    .map(([name, value]) => `${name}=${value}\n`)
    .join("");
}

function main(): void {
  const envFile = process.env.GITHUB_ENV;
  if (!envFile) {
    console.error("GITHUB_ENV isn't set: this script only runs inside GitHub Actions.");
    process.exit(1);
  }
  const settings = {
    ...localAppSettings(localStatus(), randomBytes(32).toString("hex")),
    // For the seeded test logins (npm run seed) and the tests that sign in.
    TEST_USER_PASSWORD: randomBytes(24).toString("base64url"),
  };
  for (const [name, value] of Object.entries(settings)) {
    if (!PUBLIC_SETTINGS.has(name)) console.log(`::add-mask::${value}`);
  }
  appendFileSync(envFile, githubEnvLines(settings));
  console.log(`App settings ready: ${Object.keys(settings).join(", ")}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
