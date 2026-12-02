import { NextResponse, type NextRequest } from "next/server";

import { isSameSitePost } from "@/lib/same-site";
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
  if (!isSameSitePost(request.headers)) {
    return new NextResponse(null, { status: 403 });
  }
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut({ scope: "local" });
  // 303: the browser follows with a GET, so a refresh doesn't post again.
  // A relative address keeps the browser on the address it used (the
  // development server reports "localhost" in request.url whatever it was).
  return new NextResponse(null, {
    status: 303,
    headers: { Location: "/sign-in", "Cache-Control": "no-store" },
  });
}
