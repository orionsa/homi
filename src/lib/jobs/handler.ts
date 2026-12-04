import "server-only";

import type { Database } from "@/lib/db/client";

import { findJob, JOBS, runJob, type Job } from "./registry";
import { isJobSecret } from "./secret";

export type JobRequestOptions = {
  /** The JOB_SECRET setting. */
  secret: string;
  /** Only passed by tests. */
  db?: Database;
  /** Only passed by tests. */
  registry?: Readonly<Record<string, Job>>;
};

function answer(body: Record<string, string>, status: number): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * `POST /api/jobs/<name>` (contracts/routes.md), called by Supabase Cron.
 *
 * - wrong or missing secret: 401, checked before anything else, so callers
 *   without the secret can't even learn which jobs exist
 * - unknown job: 404
 * - otherwise runs the job: 200 when it worked, 500 when it failed (the
 *   failure is recorded in `platform.job_runs` and in the log)
 *
 * Answers say only the job's name and status, never why it failed.
 */
export async function handleJobRequest(
  request: Request,
  name: string,
  { secret, db, registry = JOBS }: JobRequestOptions,
): Promise<Response> {
  if (!isJobSecret(request.headers.get("authorization"), secret)) {
    return answer({ error: "unauthorized" }, 401);
  }
  const job = findJob(name, registry);
  if (!job) {
    return answer({ error: "not found" }, 404);
  }
  const status = await runJob(name, job, db);
  return answer({ job: name, status }, status === "ok" ? 200 : 500);
}
