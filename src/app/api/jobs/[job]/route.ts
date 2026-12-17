import { parseEnv } from "@/lib/env";
import { handleJobRequest } from "@/lib/jobs/handler";

// Scheduled jobs, called by Supabase Cron with the job secret
// (contracts/routes.md; src/lib/jobs/handler.ts). Never cached.
export const dynamic = "force-dynamic";
// Room for `notifications-send`, which stops starting pushes after 45 seconds
// (spec 008, src/modules/notifications/send/sendDue.ts).
export const maxDuration = 60;

export async function POST(
  request: Request,
  { params }: { params: Promise<{ job: string }> },
): Promise<Response> {
  const { job } = await params;
  return handleJobRequest(request, job, { secret: parseEnv(process.env).JOB_SECRET });
}
