import { describe, expect, it } from "vitest";
import { checkVercelEnv, valuesToRead, type VercelEnv } from "./check-vercel-env";

const TEST_REF = "testref";

let nextId = 0;
const env = (key: string, target: string, type = "encrypted", extra: Partial<VercelEnv> = {}) => ({
  id: `env_${++nextId}`,
  key,
  type,
  target: [target],
  ...extra,
});

/** The setup in accounts-setup.md, part 4.3: each name once per environment. */
const correct: VercelEnv[] = [
  env("HOMI_ENV", "preview"),
  env("NEXT_PUBLIC_SUPABASE_URL", "preview"),
  env("NEXT_PUBLIC_SUPABASE_ANON_KEY", "preview"),
  env("DATABASE_URL", "preview", "sensitive"),
  env("SUPABASE_SERVICE_ROLE_KEY", "preview", "sensitive"),
  env("JOB_SECRET", "preview", "sensitive"),
  env("TEST_USER_PASSWORD", "preview", "sensitive"),
  env("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "preview"),
  env("VAPID_PRIVATE_KEY", "preview", "sensitive"),
  env("VAPID_SUBJECT", "preview"),
  env("HOMI_ENV", "production"),
  env("NEXT_PUBLIC_APP_URL", "production"),
  env("NEXT_PUBLIC_SUPABASE_URL", "production"),
  env("NEXT_PUBLIC_SUPABASE_ANON_KEY", "production"),
  env("DATABASE_URL", "production", "sensitive"),
  env("SUPABASE_SERVICE_ROLE_KEY", "production", "sensitive"),
  env("JOB_SECRET", "production", "sensitive"),
  env("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "production"),
  env("VAPID_PRIVATE_KEY", "production", "sensitive"),
  env("VAPID_SUBJECT", "production"),
];
const values = { HOMI_ENV: "test", NEXT_PUBLIC_SUPABASE_URL: `https://${TEST_REF}.supabase.co` };

describe("checkVercelEnv", () => {
  it("previews need the push keys (spec 008), the private one marked Sensitive", () => {
    const withoutKeys = correct.filter(
      (e) => !(e.key.includes("VAPID") && e.target.includes("preview")),
    );
    expect(checkVercelEnv(withoutKeys, values, TEST_REF)).toEqual(
      expect.arrayContaining([
        "NEXT_PUBLIC_VAPID_PUBLIC_KEY isn't set for Preview.",
        "VAPID_PRIVATE_KEY isn't set for Preview.",
        "VAPID_SUBJECT isn't set for Preview.",
      ]),
    );
    const notSensitive = correct.map((e) =>
      e.key === "VAPID_PRIVATE_KEY" ? { ...e, type: "encrypted" } : e,
    );
    expect(checkVercelEnv(notSensitive, values, TEST_REF).join("\n")).toContain(
      "VAPID_PRIVATE_KEY",
    );
  });

  it("the Google settings may be missing, but the secret ones must be Sensitive (spec 011)", () => {
    const google = (type: string) => [
      env("GOOGLE_DRIVE_CLIENT_ID", "preview"),
      env("GOOGLE_DRIVE_CLIENT_SECRET", "preview", type),
      env("GOOGLE_TOKEN_KEY", "preview", type),
    ];
    expect(checkVercelEnv([...correct, ...google("sensitive")], values, TEST_REF)).toEqual([]);
    expect(checkVercelEnv([...correct, ...google("encrypted")], values, TEST_REF)).toEqual([
      "GOOGLE_DRIVE_CLIENT_SECRET isn't marked Sensitive (preview).",
      "GOOGLE_TOKEN_KEY isn't marked Sensitive (preview).",
    ]);
  });

  it("016 FR-014 the assistant's keys have to be Sensitive once they're set", () => {
    const keys = ["TELEGRAM_BOT_TOKEN", "TELEGRAM_WEBHOOK_SECRET", "AI_API_KEY"];
    const assistant = (type: "sensitive" | "encrypted") =>
      keys.map((key) => env(key, "preview", type));
    expect(checkVercelEnv([...correct, ...assistant("sensitive")], values, TEST_REF)).toEqual([]);
    expect(checkVercelEnv([...correct, ...assistant("encrypted")], values, TEST_REF)).toEqual(
      keys.map((key) => `${key} isn't marked Sensitive (preview).`),
    );
  });

  it("AC-2.2 preview environment points at the test project", () => {
    expect(checkVercelEnv(correct, values, TEST_REF)).toEqual([]);
  });

  it("AC-2.2 fails when Preview uses the production database", () => {
    const problems = checkVercelEnv(
      correct,
      { ...values, NEXT_PUBLIC_SUPABASE_URL: "https://prodref.supabase.co" },
      TEST_REF,
    );
    expect(problems).toEqual([
      `NEXT_PUBLIC_SUPABASE_URL for Preview isn't the homi-test URL (https://${TEST_REF}.supabase.co).`,
    ]);
  });

  it("AC-2.2 fails when HOMI_ENV for Preview isn't test", () => {
    expect(checkVercelEnv(correct, { ...values, HOMI_ENV: "production" }, TEST_REF)).toEqual([
      'HOMI_ENV for Preview is "production"; it must be "test".',
    ]);
  });

  it("accepts the test URL with a trailing slash", () => {
    const withSlash = { ...values, NEXT_PUBLIC_SUPABASE_URL: `https://${TEST_REF}.supabase.co/` };
    expect(checkVercelEnv(correct, withSlash, TEST_REF)).toEqual([]);
  });

  it("names every setting missing from Preview", () => {
    const envs = correct.filter((e) => !(e.key === "JOB_SECRET" && e.target.includes("preview")));
    expect(checkVercelEnv(envs, values, TEST_REF)).toEqual(["JOB_SECRET isn't set for Preview."]);
  });

  it("fails when a variable is shared by Preview and Production", () => {
    const envs = [
      ...correct.filter((e) => e.key !== "NEXT_PUBLIC_SUPABASE_ANON_KEY"),
      { ...env("NEXT_PUBLIC_SUPABASE_ANON_KEY", "preview"), target: ["preview", "production"] },
    ];
    expect(checkVercelEnv(envs, values, TEST_REF)).toEqual([
      "NEXT_PUBLIC_SUPABASE_ANON_KEY is shared by Preview and Production. Add it twice, once per environment.",
    ]);
  });

  it("fails when a secret isn't marked Sensitive", () => {
    const envs = correct.map((e) =>
      e.key === "DATABASE_URL" && e.target.includes("production") ? { ...e, type: "encrypted" } : e,
    );
    expect(checkVercelEnv(envs, values, TEST_REF)).toEqual([
      "DATABASE_URL isn't marked Sensitive (production).",
    ]);
  });

  it("fails when TEST_USER_PASSWORD is set for Production", () => {
    const envs = [...correct, env("TEST_USER_PASSWORD", "production", "sensitive")];
    expect(checkVercelEnv(envs, values, TEST_REF)).toEqual([
      "TEST_USER_PASSWORD is set for Production. It must never be.",
    ]);
  });

  it("fails when NEXT_PUBLIC_APP_URL is set for Preview", () => {
    const envs = [...correct, env("NEXT_PUBLIC_APP_URL", "preview")];
    expect(checkVercelEnv(envs, values, TEST_REF)).toHaveLength(1);
  });

  it("fails on a branch-specific value, which would override the check", () => {
    const envs = [...correct, env("HOMI_ENV", "preview", "encrypted", { gitBranch: "feature" })];
    expect(checkVercelEnv(envs, values, TEST_REF)).toEqual([
      'HOMI_ENV has a value for branch "feature" only. Remove branch-specific values.',
    ]);
  });
});

describe("valuesToRead", () => {
  it("reads only Preview's HOMI_ENV and Supabase URL, never a secret", () => {
    const reads = valuesToRead(correct);
    expect(reads.map((r) => r.key)).toEqual(["HOMI_ENV", "NEXT_PUBLIC_SUPABASE_URL"]);
    const readIds = new Set(reads.map((r) => r.id));
    const readEnvs = correct.filter((e) => readIds.has(e.id));
    expect(readEnvs.every((e) => e.target.includes("preview") && e.type !== "sensitive")).toBe(
      true,
    );
  });

  it("doesn't try to read a value marked Sensitive, and reports it instead", () => {
    const envs = correct.map((e) =>
      e.key === "HOMI_ENV" && e.target.includes("preview") ? { ...e, type: "sensitive" } : e,
    );
    expect(valuesToRead(envs).map((r) => r.key)).toEqual(["NEXT_PUBLIC_SUPABASE_URL"]);
    expect(
      checkVercelEnv(envs, { NEXT_PUBLIC_SUPABASE_URL: values.NEXT_PUBLIC_SUPABASE_URL }, TEST_REF),
    ).toEqual([
      "HOMI_ENV is marked Sensitive for Preview, so it can't be checked. It's not secret.",
    ]);
  });
});
