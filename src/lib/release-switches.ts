import "server-only";

import type { Transaction } from "@/lib/db/transaction";

/**
 * The release switches' table, read inside a transaction (spec 001, AC-7.6;
 * research R11). Kept apart from src/lib/release.ts so the sign-in helpers in
 * src/lib/auth.ts can read the switches in the same transaction as the
 * person's membership (spec 006, T006; research R2) without the two files
 * importing each other.
 */

/** Every feature with a switch. Each one's row is added by a migration, off. */
export const FEATURES = [
  "foundation",
  "houses",
  "finance",
  "shopping",
  "tasks",
  "notifications",
  "dashboard",
  "documents",
  "export",
  "look",
  "calendar",
  "import",
  "assistant",
] as const;

export type Feature = (typeof FEATURES)[number];

/** Which features are switched on in production. A feature without a row counts as off. */
export type ReleaseSwitches = ReadonlyMap<Feature, boolean>;

/** Every switch off: what a signed-out visitor gets. (`look`, the one the database lets them read, is read by src/lib/look.ts.) */
export const NO_SWITCHES: ReleaseSwitches = new Map();

/** Whether the feature's switch is on in production. A missing row counts as off. */
export async function readReleaseSwitch(tx: Transaction, feature: Feature): Promise<boolean> {
  const row = await tx
    .selectFrom("platform.release_switches")
    .select("enabled_in_production")
    .where("feature", "=", feature)
    .executeTakeFirst();
  return row?.enabled_in_production ?? false;
}

/** Every switch, in one query (research R2, step 1). Rows for unknown features are left out. */
export async function readReleaseSwitches(tx: Transaction): Promise<ReleaseSwitches> {
  const rows = await tx
    .selectFrom("platform.release_switches")
    .select(["feature", "enabled_in_production"])
    .execute();
  const known = new Set<string>(FEATURES);
  const switches = new Map<Feature, boolean>();
  for (const row of rows) {
    if (known.has(row.feature)) switches.set(row.feature as Feature, row.enabled_in_production);
  }
  return switches;
}
