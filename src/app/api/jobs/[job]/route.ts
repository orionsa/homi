import { parseEnv } from "@/lib/env";
import { handleJobRequest } from "@/lib/jobs/handler";

// Scheduled jobs, called by Supabase Cron with the job secret
// (contracts/routes.md; src/lib/jobs/handler.ts). Never cached.
export const dynamic = "force-dynamic";
// The most the free plan allows. Room for `google-sheets-refresh`, which starts
// no new refresh after 200 seconds (spec 011, src/modules/google/commands/refresh.ts).
export const maxDuration = 300;

export async function POST(
  request: Request,
  { params }: { params: Promise<{ job: string }> },
): Promise<Response> {
  const { job } = await params;
  return handleJobRequest(request, job, { secret: parseEnv(process.env).JOB_SECRET });
}
