/**
 * AC-7.9: a preview link refuses anyone not signed in to Vercel (spec 001, T023).
 *
 * Finds the Vercel preview built from the pull request's latest commit, waits
 * until it's ready, then opens it with no cookies or credentials. Vercel
 * Authentication must refuse: either 401/403, or a redirect to Vercel's own
 * sign-in. Any answer from the app itself (a page, or a redirect within the
 * preview) fails the check.
 *
 * Usage in CI: VERCEL_READ_TOKEN=… COMMIT_SHA=… node scripts/check-preview-protection.ts
 * Written in plain TypeScript that Node 24 runs directly (no build step).
 */
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";

import { VERCEL_PROJECT, vercelGet, vercelToken } from "./vercel-api.ts";

export type Deployment = { url: string | null; state: string; target: string | null };

/** Vercel's states that will never become ready. */
const FAILED_STATES = new Set(["ERROR", "CANCELED", "DELETED", "BLOCKED"]);

/** What to do with the deployments Vercel lists for one commit. */
export type PreviewStatus =
  { kind: "ready"; url: string } | { kind: "waiting" } | { kind: "failed"; state: string };

export function previewStatus(deployments: Deployment[]): PreviewStatus {
  // Newest first, as Vercel lists them. Production builds of the same commit
  // (after a merge) aren't previews.
  const preview = deployments.find((d) => d.target !== "production");
  if (!preview) return { kind: "waiting" };
  if (preview.state === "READY" && preview.url) return { kind: "ready", url: preview.url };
  if (FAILED_STATES.has(preview.state)) return { kind: "failed", state: preview.state };
  return { kind: "waiting" };
}

/** Whether an unauthenticated answer is Vercel refusing, with a reason either way. */
export function checkRefusal(
  status: number,
  location: string | null,
): { refused: boolean; reason: string } {
  if (status === 401 || status === 403) {
    return { refused: true, reason: `answered ${status}` };
  }
  if (status >= 300 && status < 400 && location) {
    const host = new URL(location, "https://preview.invalid").hostname;
    if (host === "vercel.com" || host.endsWith(".vercel.com")) {
      return { refused: true, reason: `redirected to Vercel's sign-in (${host})` };
    }
    return { refused: false, reason: `redirected to ${host}, not to Vercel's sign-in` };
  }
  return { refused: false, reason: `answered ${status}, so the app was reachable` };
}

const listSchema = z.object({
  deployments: z.array(
    z.object({
      url: z.string().nullable(),
      state: z.string().optional(),
      readyState: z.string().optional(),
      target: z.string().nullable().optional(),
    }),
  ),
});

const WAIT_MINUTES = 15;
const POLL_SECONDS = 15;

async function findPreview(token: string, sha: string): Promise<string> {
  const deadline = Date.now() + WAIT_MINUTES * 60_000;
  const query = new URLSearchParams({ projectId: VERCEL_PROJECT, sha, limit: "10" });
  while (Date.now() < deadline) {
    const { deployments } = await vercelGet(`/v7/deployments?${query}`, token, listSchema);
    const status = previewStatus(
      deployments.map((d) => ({
        url: d.url,
        state: d.state ?? d.readyState ?? "UNKNOWN",
        target: d.target ?? null,
      })),
    );
    if (status.kind === "ready") return status.url;
    if (status.kind === "failed") {
      throw new Error(`The preview for this commit didn't deploy (Vercel says ${status.state}).`);
    }
    console.log(`Waiting for the preview of ${sha.slice(0, 7)} to be ready…`);
    await sleep(POLL_SECONDS * 1000);
  }
  throw new Error(`No ready preview for ${sha.slice(0, 7)} after ${WAIT_MINUTES} minutes.`);
}

async function main(): Promise<void> {
  const token = vercelToken();
  const sha = process.env.COMMIT_SHA;
  if (!sha) throw new Error("COMMIT_SHA isn't set (the pull request's latest commit).");

  const host = await findPreview(token, sha);
  // No cookies, no token: exactly what a stranger with the link would send.
  const response = await fetch(`https://${host}/`, { redirect: "manual" });
  const result = checkRefusal(response.status, response.headers.get("location"));

  if (!result.refused) {
    console.error(`The preview ${host} is open to anyone: it ${result.reason}.`);
    console.error(
      "Turn on Vercel Authentication with Standard Protection (accounts-setup.md, part 4.2).",
    );
    process.exitCode = 1;
    return;
  }
  console.log(`The preview ${host} refuses visitors who aren't signed in: it ${result.reason}.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : "The check failed.");
    process.exitCode = 1;
  });
}
