/**
 * AC-2.4: every seeded test login can sign in to the test project (spec 001, T024).
 *
 * Runs after the seed. Signs in as each seeded login through Supabase's
 * sign-in service with the publishable key and TEST_USER_PASSWORD, exactly as
 * the app's sign-in form does, then signs that session out again. Fails if
 * any login can't sign in. Passwords and tokens are never printed.
 *
 * Refuses production, like the seed.
 *
 * Usage in CI (after scripts/test-project-settings.ts and the seed):
 *   node scripts/check-test-logins.ts
 * Written in plain TypeScript that Node 24 runs directly (no build step).
 */
import { fileURLToPath } from "node:url";
import { z } from "zod";

import { SEED_LOGINS_WITHOUT_HOUSE, SEED_MEMBERS } from "./seed.ts";

/** Every seeded login: members with an email, and logins without a house. */
export function seededLogins(): string[] {
  return [
    ...SEED_MEMBERS.flatMap((member) => (member.email ? [member.email] : [])),
    ...SEED_LOGINS_WITHOUT_HOUSE,
  ];
}

const settingsSchema = z.object({
  HOMI_ENV: z.enum(["local", "test"], {
    error: "HOMI_ENV must be local or test: test logins never exist in production.",
  }),
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1),
  TEST_USER_PASSWORD: z.string().min(12),
});

const sessionSchema = z.object({ access_token: z.string() });

async function signInAndOut(
  url: string,
  publicKey: string,
  email: string,
  password: string,
): Promise<string | null> {
  const headers = { apikey: publicKey, "Content-Type": "application/json" };
  const response = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers,
    body: JSON.stringify({ email, password }),
  });
  if (!response.ok) return `HTTP ${response.status}`;
  const { access_token } = sessionSchema.parse(await response.json());
  // Leave no session behind on the test project.
  await fetch(`${url}/auth/v1/logout?scope=local`, {
    method: "POST",
    headers: { ...headers, Authorization: `Bearer ${access_token}` },
  });
  return null;
}

async function main(): Promise<void> {
  const parsed = settingsSchema.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(
      `Settings missing or invalid: ${parsed.error.issues.map((i) => i.path.join(".")).join(", ")}.`,
    );
  }
  const settings = parsed.data;

  const failures: string[] = [];
  for (const email of seededLogins()) {
    const problem = await signInAndOut(
      settings.NEXT_PUBLIC_SUPABASE_URL,
      settings.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      email,
      settings.TEST_USER_PASSWORD,
    );
    console.log(`  ${email}: ${problem ? `can't sign in (${problem})` : "signed in"}`);
    if (problem) failures.push(email);
  }

  if (failures.length > 0) {
    console.error(`${failures.length} test login(s) can't sign in to the test project.`);
    console.error(
      "Check that email sign-in is on for homi-test (accounts-setup.md, part 2.4) " +
        "and that TEST_USER_PASSWORD matches in GitHub and Vercel.",
    );
    process.exitCode = 1;
    return;
  }
  console.log(`All ${seededLogins().length} test logins can sign in.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : "The check failed.");
    process.exitCode = 1;
  });
}
