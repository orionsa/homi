import "server-only";

import { notFound } from "next/navigation";

import { getReleaseSwitches } from "@/lib/auth";
import { parseEnv, type Env } from "@/lib/env";
import type { Feature } from "@/lib/release-switches";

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
 * needed. All the switches are read once per request, in one query.
 *
 * A gated page starts with `await requireReleased("feature")`; a link to it
 * is shown only when `await isReleased("feature")`.
 */

export {
  FEATURES,
  readReleaseSwitch,
  readReleaseSwitches,
  type Feature,
  type ReleaseSwitches,
} from "@/lib/release-switches";

/**
 * A switch for this request. All switches are read in one query, together with
 * the person's membership, once per request (src/lib/auth.ts,
 * `getReleaseSwitches`; spec 006, T006). Signed out, every switch counts as
 * off: unreleased pages are members-only anyway. (`look`, the one switch the
 * database lets visitors read, is read for them by src/lib/look.ts.)
 */
async function readForThisRequest(feature: Feature): Promise<boolean> {
  return (await getReleaseSwitches()).get(feature) ?? false;
}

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
