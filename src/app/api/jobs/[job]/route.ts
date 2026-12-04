import { parseEnv } from "@/lib/env";
import { handleJobRequest } from "@/lib/jobs/handler";

// Scheduled jobs, called by Supabase Cron with the job secret
// (contracts/routes.md; src/lib/jobs/handler.ts). Never cached.
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ job: string }> },
): Promise<Response> {
  const { job } = await params;
  return handleJobRequest(request, job, { secret: parseEnv(process.env).JOB_SECRET });
}
