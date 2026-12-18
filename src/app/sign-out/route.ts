import { NextResponse, type NextRequest } from "next/server";

import { getSession } from "@/lib/auth";
import { withUserTransaction } from "@/lib/db/transaction";
import { log } from "@/lib/log";
import { clearDeviceCookie, readDeviceCookie } from "@/lib/notifications/device-cookie";
import { isSameSitePost } from "@/lib/same-site";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isNotificationError, removeDevice } from "@/modules/notifications";

/**
 * Sign out (contracts/routes.md; AC-1.5, FR-004). Ends the session on this
 * device only, then shows the sign-in screen. Signed-in pages are sent as
 * "no-store" (src/proxy.ts), so Back can't show them afterwards.
 *
 * POST only, from a form on this site: a link or another site can't sign
 * anyone out.
 *
 * Spec 008 (AC-6.3): first this browser's device (the `homi_device` cookie)
 * is turned off, so it gets no notifications until the person turns them on
 * again here. The page dropped the browser's subscription before posting.
 */
export async function POST(request: NextRequest) {
  if (!isSameSitePost(request.headers)) {
    return new NextResponse(null, { status: 403 });
  }
  await turnOffThisDevice();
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

/** Turns off this browser's saved device, if any. Signing out goes on whatever happens. */
async function turnOffThisDevice(): Promise<void> {
  const deviceId = await readDeviceCookie();
  if (!deviceId) return;
  await clearDeviceCookie();
  const user = await getSession();
  if (!user) return;
  try {
    await withUserTransaction(user, (tx) => removeDevice(tx, deviceId));
  } catch (error) {
    // Already off, someone else's, or no longer a member: nothing to turn off.
    if (!isNotificationError(error)) log.error("Signing out couldn't turn off a device", { error });
  }
}
