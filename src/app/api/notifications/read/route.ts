import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { getSession } from "@/lib/auth";
import { withUserTransaction } from "@/lib/db/transaction";
import { isReleased } from "@/lib/release";
import { isSameSitePost } from "@/lib/same-site";
import { isNotificationError, markRead } from "@/modules/notifications";

const bodySchema = z.object({ id: z.uuid() });

/**
 * Marks one notification read (spec 008, AC-2.6; contracts/routes.md
 * `POST /api/notifications/read`): the service worker posts here when a
 * phone notification is tapped, so the list is right even before the page
 * opens. Only from this site, only signed in, only the person's own
 * notification. "Page not found" while notifications aren't released.
 *
 * Answers: 204 done; 400 a bad body; 401 signed out; 403 another site;
 * 404 not theirs, unknown, or not released.
 */
export async function POST(request: NextRequest) {
  if (!(await isReleased("notifications"))) return new NextResponse(null, { status: 404 });
  // The worker's fetch always says where it came from; a post without Origin isn't it.
  if (request.headers.get("origin") === null || !isSameSitePost(request.headers)) {
    return new NextResponse(null, { status: 403 });
  }
  const user = await getSession();
  if (!user) return new NextResponse(null, { status: 401 });
  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return new NextResponse(null, { status: 400 });
  try {
    await withUserTransaction(user, (tx) => markRead(tx, body.data.id));
  } catch (error) {
    if (isNotificationError(error)) return new NextResponse(null, { status: 404 });
    throw error;
  }
  return new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
