/**
 * One command from a fresh clone to a running local app (spec 001, AC-2.6,
 * FR-034; quickstart).
 *
 *   npm run setup:local
 *
 * 1. Starts local Supabase in Docker (Docker Desktop must be open).
 * 2. Writes .env.local with the local addresses and keys, and a generated
 *    TEST_USER_PASSWORD and JOB_SECRET. Running it again keeps the password
 *    and job secret already there, and any other lines you added. Points the
 *    export at the fake Google (npm run fake:google), and the assistant at the
 *    fake Telegram and AI (npm run fake:telegram), unless you set real ones.
 * 3. Applies any new migrations and seeds the test houses and logins.
 *
 * Nothing secret is printed. .env.local is never committed (.gitignore).
 * Written in plain TypeScript that Node 24 runs directly (no build step).
 */
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

import { localAppSettings, localStatus } from "./local-supabase.ts";
import { SEED_LOGINS_WITHOUT_HOUSE, SEED_MEMBERS, seed, seedSettings } from "./seed.ts";

const ENV_FILE = ".env.local";

/** A random secret that's safe in an env file (letters, digits, - and _). */
export function generateSecret(): string {
  return randomBytes(24).toString("base64url");
}

/**
 * The settings to write: local Supabase's values, the existing password and
 * job secret if there are any (so they don't change on every run), and any
 * other lines already in the file.
 */
export function mergeLocalSettings(
  existing: Record<string, string>,
  fromSupabase: Record<string, string>,
  newSecret: () => string,
): Record<string, string> {
  return {
    ...existing,
    ...fromSupabase,
    JOB_SECRET: existing.JOB_SECRET || newSecret(),
    TEST_USER_PASSWORD: existing.TEST_USER_PASSWORD || newSecret(),
  };
}

/** Where `npm run fake:google` listens. */
export const FAKE_GOOGLE_PORT = 3010;

/**
 * The settings for the fake Google (spec 011, research R13), with a token key
 * made on this computer. Google settings already there are left as they are:
 * they may be real ones, to try the real Google.
 */
export function withFakeGoogle(
  settings: Record<string, string>,
  newSecret: () => string,
  newKey: () => string,
): Record<string, string> {
  if (Object.entries(settings).some(([name, value]) => name.startsWith("GOOGLE_") && value)) {
    return settings;
  }
  const address = `http://127.0.0.1:${FAKE_GOOGLE_PORT}`;
  return {
    ...settings,
    GOOGLE_DRIVE_CLIENT_ID: "fake-google",
    GOOGLE_DRIVE_CLIENT_SECRET: newSecret(),
    GOOGLE_TOKEN_KEY: newKey(),
    GOOGLE_ACCOUNTS_URL: address,
    GOOGLE_API_URL: address,
  };
}

/** Where `npm run fake:telegram` listens: its page, and the fake AI. */
export const FAKE_TELEGRAM_PORT = 3011;
export const FAKE_AI_PORT = 3012;

/**
 * The settings for the fake Telegram and the fake AI (spec 016), with made-up
 * keys. Assistant settings already there are left as they are: they may be real.
 */
export function withFakeAssistant(
  settings: Record<string, string>,
  newSecret: () => string,
): Record<string, string> {
  if (
    Object.entries(settings).some(
      ([name, value]) => (name.startsWith("TELEGRAM_") || name.startsWith("AI_")) && value,
    )
  ) {
    return settings;
  }
  return {
    ...settings,
    TELEGRAM_BOT_TOKEN: `1000:${newSecret()}`,
    TELEGRAM_BOT_USERNAME: "homi_fake_bot",
    TELEGRAM_WEBHOOK_SECRET: newSecret(),
    TELEGRAM_API_URL: `http://127.0.0.1:${FAKE_TELEGRAM_PORT}`,
    AI_BASE_URL: `http://127.0.0.1:${FAKE_AI_PORT}/v1`,
    AI_API_KEY: newSecret(),
    AI_MODEL: "fake",
    AI_PROVIDER_NAME: "Fake AI",
  };
}

export function envFileContent(settings: Record<string, string>): string {
  const lines = Object.entries(settings).map(([name, value]) => `${name}=${value}`);
  return [
    "# Written by `npm run setup:local` (scripts/setup-local.ts). Never commit this file.",
    "# Every setting is described in specs/001-foundation/contracts/environment.md.",
    ...lines,
    "",
  ].join("\n");
}

function run(command: string, args: string[]): void {
  const result = spawnSync(command, args, { stdio: "inherit" });
  if (result.status !== 0) {
    throw new Error(`"${command} ${args.join(" ")}" failed. See the messages above.`);
  }
}

async function main(): Promise<void> {
  console.log("1/3 Starting local Supabase (the first time downloads its images: a few minutes)…");
  // Supabase prints its local keys when it starts; they're local-only
  // defaults, but the output is kept quiet anyway.
  const start = spawnSync("npx", ["supabase", "start"], { encoding: "utf8" });
  if (start.status !== 0) {
    throw new Error("Local Supabase didn't start. Is Docker Desktop open? Then run this again.");
  }

  console.log(`2/3 Writing ${ENV_FILE}…`);
  const existing = existsSync(ENV_FILE) ? parseEnv(readFileSync(ENV_FILE, "utf8")) : {};
  const settings = withFakeAssistant(
    withFakeGoogle(
      mergeLocalSettings(
        existing as Record<string, string>,
        localAppSettings(localStatus(), generateSecret()),
        generateSecret,
      ),
      generateSecret,
      () => randomBytes(32).toString("base64"),
    ),
    generateSecret,
  );
  writeFileSync(ENV_FILE, envFileContent(settings), { mode: 0o600 });

  console.log("3/3 Applying migrations and seeding test data…");
  run("npx", ["supabase", "migration", "up"]);
  await seed(seedSettings(settings));

  console.log("\nReady. Start the app with: npm run dev");
  console.log("Test logins (password: TEST_USER_PASSWORD in .env.local):");
  for (const member of SEED_MEMBERS) {
    if (member.email)
      console.log(`  ${member.email} · ${member.displayName} (${member.role}, ${member.house})`);
  }
  for (const email of SEED_LOGINS_WITHOUT_HOUSE) console.log(`  ${email} · no house`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
