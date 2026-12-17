import { describe, expect, it } from "vitest";
import { generateVAPIDKeys } from "web-push";

import { parseEnv } from "../src/lib/env";
import { keyLines } from "./vapid-keys";

describe("npm run vapid-keys", () => {
  it("prints a pair the app accepts, with the setting names", () => {
    const keys = generateVAPIDKeys();
    const lines = keyLines(keys);
    const value = (name: string) =>
      lines.find((line) => line.startsWith(`${name}=`))?.slice(name.length + 1);
    expect(value("NEXT_PUBLIC_VAPID_PUBLIC_KEY")).toBe(keys.publicKey);
    expect(value("VAPID_PRIVATE_KEY")).toBe(keys.privateKey);
    expect(() =>
      parseEnv({
        HOMI_ENV: "production",
        NEXT_PUBLIC_APP_URL: "https://example.com",
        NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
        NEXT_PUBLIC_SUPABASE_ANON_KEY: "fake-anon-key",
        DATABASE_URL: "postgresql://fake@127.0.0.1:54322/postgres",
        SUPABASE_SERVICE_ROLE_KEY: "fake-service-role-key",
        JOB_SECRET: "fake-job-secret-that-is-at-least-32-chars",
        NEXT_PUBLIC_VAPID_PUBLIC_KEY: keys.publicKey,
        VAPID_PRIVATE_KEY: keys.privateKey,
        VAPID_SUBJECT: "https://example.com",
      }),
    ).not.toThrow();
  });
});
