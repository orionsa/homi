import { NextResponse, type NextRequest } from "next/server";

import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Sign out (contracts/routes.md; AC-1.5, FR-004). Ends the session on this
 * device only, then shows the sign-in screen. Signed-in pages are sent as
 * "no-store" (src/proxy.ts), so Back can't show them afterwards.
 *
 * POST only, from a form on this site: a link or another site can't sign
 * anyone out.
 */
export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin) {
    return new NextResponse(null, { status: 403 });
  }
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut({ scope: "local" });
  // 303: the browser follows with a GET, so a refresh doesn't post again.
  const response = NextResponse.redirect(new URL("/sign-in", request.url), 303);
  response.headers.set("Cache-Control", "no-store");
  return response;
}
