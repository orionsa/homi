/**
 * Runs a scheduled job by hand (spec 001, T026, FR-033).
 *
 * Calls the app's job endpoint exactly as Supabase Cron does: a POST to
 * `<app address>/api/jobs/<name>` with the job secret. The app must be
 * running (`npm run dev`). Reads NEXT_PUBLIC_APP_URL and JOB_SECRET from
 * `.env.local`; the secret is never printed.
 *
 * Usage:
 *   npm run job -- heartbeat
 * Written in plain TypeScript that Node 24 runs directly (no build step).
 */
import { fileURLToPath } from "node:url";

export type JobCall = { url: string; headers: Record<string, string> };

/** The request to send, or a plain-language problem. */
export function jobCall(
  name: string | undefined,
  env: Record<string, string | undefined>,
): JobCall | string {
  if (!name || !/^[a-z][a-z0-9-]*$/.test(name)) {
    return "Name a job, for example: npm run job -- heartbeat";
  }
  if (!env.JOB_SECRET) {
    return "JOB_SECRET is missing from .env.local (run npm run setup:local).";
  }
  const appUrl = (env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  return {
    url: `${appUrl}/api/jobs/${name}`,
    headers: { Authorization: `Bearer ${env.JOB_SECRET}`, "Content-Type": "application/json" },
  };
}

/** What an answer from the endpoint means, in plain words. */
export function describeAnswer(name: string, status: number): string {
  switch (status) {
    case 200:
      return `${name}: done.`;
    case 401:
      return `${name}: refused. JOB_SECRET in .env.local doesn't match the running app's.`;
    case 404:
      return `${name}: no job with that name (see src/lib/jobs/registry.ts).`;
    case 500:
      return `${name}: the job failed. The app's log (npm run dev) says why.`;
    default:
      return `${name}: unexpected answer (HTTP ${status}).`;
  }
}

async function main(): Promise<void> {
  const name = process.argv[2];
  const call = jobCall(name, process.env);
  if (typeof call === "string") {
    console.error(call);
    process.exitCode = 1;
    return;
  }
  let status: number;
  try {
    const response = await fetch(call.url, { method: "POST", headers: call.headers, body: "{}" });
    status = response.status;
  } catch {
    console.error(`Can't reach ${new URL(call.url).origin}. Is the app running (npm run dev)?`);
    process.exitCode = 1;
    return;
  }
  const message = describeAnswer(name!, status);
  if (status === 200) {
    console.log(message);
  } else {
    console.error(message);
    process.exitCode = 1;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  void main();
}
