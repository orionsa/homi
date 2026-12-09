import { z } from "zod";

/**
 * Every setting the app reads, validated once at startup.
 *
 * The full list, and where each value lives in each environment, is in
 * specs/001-foundation/contracts/environment.md. Values never appear in the
 * repository; locally they come from `.env.local` (see `.env.example`).
 */

const nonEmpty = z.string({ error: "required" }).trim().min(1, "required");

const envSchema = z.object({
  HOMI_ENV: z.enum(["local", "test", "production"], {
    error: "required, one of: local, test, production",
  }),
  NEXT_PUBLIC_APP_URL: z.url({ error: "must be a full URL" }).optional(),
  /**
   * Set by Vercel: the branch's fixed address (for the `test` branch, the
   * fixed test address). Preferred when NEXT_PUBLIC_APP_URL is unset.
   */
  VERCEL_BRANCH_URL: z.string().optional(),
  /** Set by Vercel: this one deployment's own address. The last fallback. */
  VERCEL_URL: z.string().optional(),
  NEXT_PUBLIC_SUPABASE_URL: z.url({ error: "required, a full URL" }),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: nonEmpty,
  DATABASE_URL: nonEmpty,
  SUPABASE_SERVICE_ROLE_KEY: nonEmpty,
  JOB_SECRET: z
    .string({ error: "required, at least 32 characters" })
    .min(32, "required, at least 32 characters"),
  TEST_USER_PASSWORD: z.string().optional(),
  /** Shown on the privacy page (spec 004). Personal data: never in the repository. */
  HOMI_CONTACT_EMAIL: z.email({ error: "must be an email address" }).optional(),
});

/**
 * Rules that involve more than one setting. Checked on the raw values, so they
 * are reported together with every other problem, even when other settings
 * are missing (Zod skips refinements once a field has failed).
 */
function crossSettingProblems(source: Record<string, string | undefined>): string[] {
  const problems: string[] = [];
  if (!source.NEXT_PUBLIC_APP_URL && !source.VERCEL_URL) {
    problems.push(
      "NEXT_PUBLIC_APP_URL: required (or VERCEL_URL, which Vercel sets on its deployments)",
    );
  }
  if (isProduction(source) && source.TEST_USER_PASSWORD) {
    problems.push(
      "TEST_USER_PASSWORD: must not be set in production (test sign-in must not exist there)",
    );
  }
  return problems;
}

export type Env = z.infer<typeof envSchema> & {
  /**
   * The app's own address, used in links the app sends out (invites, the
   * Google sign-in return address): NEXT_PUBLIC_APP_URL, else Vercel's branch
   * address, else Vercel's deployment address.
   */
  appUrl: string;
};

/**
 * Whether this is the production app. Developer pages, test sign-in and test
 * users don't exist there (spec 001, AC-7.5, FR-045). The one place that
 * decides it, so every guard asks the same question. Takes validated
 * settings (parseEnv) or raw ones, such as process.env.
 */
export function isProduction(env: Readonly<Record<string, unknown>>): boolean {
  return env.HOMI_ENV === "production";
}

/** Thrown when settings are missing or invalid. Its message never contains a value. */
export class EnvError extends Error {
  constructor(public readonly problems: string[]) {
    super(
      [
        "Homi can't start: some settings are missing or invalid.",
        ...problems.map((p) => `  - ${p}`),
        "Locally, copy .env.example to .env.local and fill it in.",
        "Every setting is described in specs/001-foundation/contracts/environment.md.",
      ].join("\n"),
    );
    this.name = "EnvError";
  }
}

/**
 * Validates a set of settings. Pure function: pass `process.env` in the app,
 * or a plain object in tests. Reports setting names only, never values.
 */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);
  const problems = [
    ...(result.success
      ? []
      : result.error.issues.map(
          (issue) => `${issue.path.join(".") || "(settings)"}: ${issue.message}`,
        )),
    ...crossSettingProblems(source),
  ];
  if (!result.success || problems.length > 0) {
    throw new EnvError(problems);
  }
  const env = result.data;
  const appUrl =
    env.NEXT_PUBLIC_APP_URL ?? `https://${env.VERCEL_BRANCH_URL || env.VERCEL_URL || ""}`;
  return { ...env, appUrl };
}
