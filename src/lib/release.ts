import "server-only";

import { notFound } from "next/navigation";
import { cache } from "react";

import { getSession } from "@/lib/auth";
import { withUserTransaction, type Transaction } from "@/lib/db/transaction";
import { parseEnv, type Env } from "@/lib/env";

/**
 * Release switches (spec 001, AC-7.6, FR-046; research R11; decision #26).
 *
 * `main` goes to production on every merge, so a feature that isn't finished
 * must be invisible there. Each feature has a switch: a row in
 * `platform.release_switches`, off in production until the product owner
 * approves the feature. Locally and on previews every feature is on.
 *
 * The product owner flips a switch in the Supabase dashboard
 * (docs/runbooks/release-switches.md). It takes effect on the next request:
 * nothing is cached beyond one request, and no code change or redeploy is
 * needed.
 *
 * A gated page starts with `await requireReleased("feature")`; a link to it
 * is shown only when `await isReleased("feature")`.
 */

/** Every feature with a switch. Each one's row is added by a migration, off. */
export const FEATURES = [
  "foundation",
  "houses",
  "finance",
  "shopping",
  "tasks",
  "notifications",
] as const;

export type Feature = (typeof FEATURES)[number];

/** Whether the feature's switch is on in production. A missing row counts as off. */
export async function readReleaseSwitch(tx: Transaction, feature: Feature): Promise<boolean> {
  const row = await tx
    .selectFrom("platform.release_switches")
    .select("enabled_in_production")
    .where("feature", "=", feature)
    .executeTakeFirst();
  return row?.enabled_in_production ?? false;
}

/**
 * Reads a switch once per request. The table is readable only when signed
 * in; signed out, every switch counts as off (unreleased pages are
 * members-only anyway).
 */
const readForThisRequest = cache(async (feature: Feature): Promise<boolean> => {
  const user = await getSession();
  if (!user) return false;
  return withUserTransaction(user, (tx) => readReleaseSwitch(tx, feature));
});

export type ReleaseContext = {
  homiEnv: Env["HOMI_ENV"];
  /** How the production switch is read: the database in the app, a stand-in in tests. */
  readSwitch: (feature: Feature) => Promise<boolean>;
};

function appContext(): ReleaseContext {
  return { homiEnv: parseEnv(process.env).HOMI_ENV, readSwitch: readForThisRequest };
}

/** True locally and on previews; in production, the feature's switch. */
export async function isReleased(
  feature: Feature,
  context: ReleaseContext = appContext(),
): Promise<boolean> {
  if (context.homiEnv !== "production") return true;
  return context.readSwitch(feature);
}

/** For a gated page: "page not found" while its feature is off. */
export async function requireReleased(
  feature: Feature,
  context: ReleaseContext = appContext(),
): Promise<void> {
  if (!(await isReleased(feature, context))) notFound();
}
