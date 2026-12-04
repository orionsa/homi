/**
 * The sign-in limit (spec 001, T031, AC-7.8, FR-048).
 *
 * Supabase enforces it on the hosted projects only; local Supabase never does
 * (see supabase/config.toml). So this checks that the value Homi records is
 * the same everywhere it's written: the local settings and the setup guide,
 * which says what the hosted projects use.
 */
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

/** Supabase's hosted default: sign-ups and sign-ins per IP address per 5 minutes. */
const SIGN_IN_LIMIT = 30;

/** One `key = number` from a `[section]` of a TOML file (enough for config.toml). */
function tomlNumber(toml: string, section: string, key: string): number | undefined {
  const lines = toml.split("\n");
  const start = lines.findIndex((line) => line.trim() === `[${section}]`);
  if (start === -1) return undefined;
  for (const line of lines.slice(start + 1)) {
    if (/^\s*\[/.test(line)) break;
    const match = new RegExp(`^\\s*${key}\\s*=\\s*(\\d+)\\s*$`).exec(line);
    if (match) return Number(match[1]);
  }
  return undefined;
}

describe("sign-in limit", () => {
  it("AC-7.8 the local settings state the hosted sign-in limit explicitly", () => {
    const config = readFileSync("supabase/config.toml", "utf8");
    expect(tomlNumber(config, "auth.rate_limit", "sign_in_sign_ups")).toBe(SIGN_IN_LIMIT);
  });

  it("AC-7.8 the setup guide records the same limit for the hosted projects", () => {
    const guide = readFileSync("docs/runbooks/accounts-setup.md", "utf8");
    expect(guide).toContain(`sign-ups and sign-ins ${SIGN_IN_LIMIT} per 5 minutes per IP`);
  });
});
