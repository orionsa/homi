import { z } from "zod";

/**
 * Every setting the app reads, validated once at startup.
 *
 * The full list, and where each value lives in each environment, is in
 * specs/001-foundation/contracts/environment.md. Values never appear in the
 * repository; locally they come from `.env.local` (see `.env.example`).
 */

const nonEmpty = z.string({ error: "required" }).trim().min(1, "required");

/** An empty value counts as not set, as when a setting is cleared rather than removed. */
const optional = <Schema extends z.ZodType>(schema: Schema) =>
  z.preprocess((value) => (value === "" ? undefined : value), schema.optional());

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
  /**
   * The push keys (spec 008, research R3; docs/runbooks/push-keys.md): one
   * pair per environment, made with `npm run vapid-keys`. The public key is
   * for browsers to subscribe; the private key signs every push and is secret.
   * Required in production and on previews (`test`), optional locally.
   */
  NEXT_PUBLIC_VAPID_PUBLIC_KEY: z
    .string()
    .regex(/^[A-Za-z0-9_-]{87}$/, "must be the public key npm run vapid-keys printed")
    .optional(),
  VAPID_PRIVATE_KEY: z
    .string()
    .regex(/^[A-Za-z0-9_-]{43}$/, "must be the private key npm run vapid-keys printed")
    .optional(),
  /** The app's https address: push services may use it to contact the sender. */
  VAPID_SUBJECT: z
    .url({ protocol: /^https$/, error: "must be the app's https address" })
    .optional(),
  /**
   * "1": pushes are accepted without being sent anywhere (spec 008, research
   * R16), so the browser tests never call Apple or Google. Local runs only.
   */
  HOMI_FAKE_PUSH: z.literal("1", { error: "must be 1, or not set" }).optional(),
  /**
   * The "Homi Drive" client and the key that encrypts each adult's access to
   * their Drive (spec 011; docs/runbooks/accounts-setup.md, part 9). Optional
   * everywhere, all three together: without them there's no export to Google
   * Sheets. The secret and the key are secret.
   */
  GOOGLE_DRIVE_CLIENT_ID: optional(z.string().trim().min(1)),
  GOOGLE_DRIVE_CLIENT_SECRET: optional(z.string().trim().min(1)),
  GOOGLE_TOKEN_KEY: optional(
    // 32 bytes in base64 are always 43 characters and one "=".
    z.string().regex(/^[A-Za-z0-9+/]{43}=$/, "must be what openssl rand -base64 32 printed"),
  ),
  /** The fake Google's addresses (npm run fake:google). Local runs only. */
  GOOGLE_ACCOUNTS_URL: optional(z.url({ error: "must be a full URL" })),
  GOOGLE_API_URL: optional(z.url({ error: "must be a full URL" })),
  /**
   * The assistant (spec 016, contracts/assistant.md; docs/runbooks/assistant.md):
   * the Telegram bot, and the AI that reads its messages. Optional everywhere,
   * all seven together: without them there's no assistant. The bot's token, the
   * webhook's secret and the AI's key are secret.
   */
  TELEGRAM_BOT_TOKEN: optional(
    z.string().regex(/^\d{3,20}:[A-Za-z0-9_-]{20,100}$/, "must be the token BotFather gave"),
  ),
  TELEGRAM_BOT_USERNAME: optional(
    z.string().regex(/^[A-Za-z0-9_]{5,32}$/, "must be the bot's username, without @"),
  ),
  TELEGRAM_WEBHOOK_SECRET: optional(
    z.string().regex(/^[A-Za-z0-9_-]{32,256}$/, "must be at least 32 letters and digits"),
  ),
  AI_BASE_URL: optional(z.url({ protocol: /^https?$/, error: "must be a full URL" })),
  AI_API_KEY: optional(z.string().trim().min(1)),
  AI_MODEL: optional(z.string().trim().min(1)),
  AI_PROVIDER_NAME: optional(z.string().trim().min(1).max(60)),
  /** The fake Telegram's address (npm run fake:telegram). Local runs only. */
  TELEGRAM_API_URL: optional(z.url({ error: "must be a full URL" })),
});

/** The export's settings, all three set together. */
export const GOOGLE_SETTINGS = [
  "GOOGLE_DRIVE_CLIENT_ID",
  "GOOGLE_DRIVE_CLIENT_SECRET",
  "GOOGLE_TOKEN_KEY",
] as const;

/** Where the fake Google is: both, or neither. */
const FAKE_GOOGLE_SETTINGS = ["GOOGLE_ACCOUNTS_URL", "GOOGLE_API_URL"] as const;

/** The assistant's settings, all seven set together. */
export const ASSISTANT_SETTINGS = [
  "TELEGRAM_BOT_TOKEN",
  "TELEGRAM_BOT_USERNAME",
  "TELEGRAM_WEBHOOK_SECRET",
  "AI_BASE_URL",
  "AI_API_KEY",
  "AI_MODEL",
  "AI_PROVIDER_NAME",
] as const;

/** The push key settings, all three set together. */
export const PUSH_KEY_SETTINGS = [
  "NEXT_PUBLIC_VAPID_PUBLIC_KEY",
  "VAPID_PRIVATE_KEY",
  "VAPID_SUBJECT",
] as const;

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
  if (source.HOMI_FAKE_PUSH && source.HOMI_ENV !== "local") {
    problems.push("HOMI_FAKE_PUSH: only for local runs (the browser tests)");
  }
  const pushSet = PUSH_KEY_SETTINGS.filter((name) => source[name]);
  const pushRequired = source.HOMI_ENV === "production" || source.HOMI_ENV === "test";
  if (pushRequired || pushSet.length > 0) {
    for (const name of PUSH_KEY_SETTINGS) {
      if (source[name]) continue;
      problems.push(
        pushRequired
          ? `${name}: required in production and on previews (docs/runbooks/push-keys.md)`
          : `${name}: required with the other push keys (set all three, or none locally)`,
      );
    }
  }
  if (GOOGLE_SETTINGS.some((name) => source[name])) {
    for (const name of GOOGLE_SETTINGS) {
      if (!source[name]) {
        problems.push(`${name}: required with the other Google settings (set all three, or none)`);
      }
    }
  }
  if (ASSISTANT_SETTINGS.some((name) => source[name])) {
    for (const name of ASSISTANT_SETTINGS) {
      if (!source[name]) {
        problems.push(`${name}: required with the other assistant settings (set all, or none)`);
      }
    }
  }
  if (source.HOMI_ENV !== "local") {
    if (source.TELEGRAM_API_URL) {
      problems.push("TELEGRAM_API_URL: only for local runs (the fake Telegram)");
    }
    if (source.AI_BASE_URL && !source.AI_BASE_URL.startsWith("https://")) {
      problems.push("AI_BASE_URL: must start with https:// outside local runs");
    }
  }
  if (FAKE_GOOGLE_SETTINGS.some((name) => source[name])) {
    for (const name of FAKE_GOOGLE_SETTINGS) {
      if (source.HOMI_ENV !== "local" && source[name]) {
        problems.push(`${name}: only for local runs (the fake Google)`);
      } else if (source.HOMI_ENV === "local" && !source[name]) {
        problems.push(`${name}: required with the fake Google's other address (both, or none)`);
      }
    }
  }
  return problems;
}

/**
 * A warning for local runs without push keys: everything works except
 * phone notifications. Null when they're set.
 */
export function pushKeysWarning(source: Record<string, string | undefined>): string | null {
  if (PUSH_KEY_SETTINGS.every((name) => source[name])) return null;
  return "Push keys aren't set: phone notifications won't be sent. To try them, run npm run vapid-keys and add the three settings to .env.local (docs/runbooks/push-keys.md).";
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
