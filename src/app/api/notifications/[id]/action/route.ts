import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { actOnNotification } from "@/app/(app)/(shell)/notifications/act";
import { getMembership, getSession } from "@/lib/auth";
import { syncHouseCalendarsAfterResponse } from "@/lib/calendar/sync-after";
import { sendHouseAfterResponse } from "@/lib/notifications/send-after";
import { isReleased } from "@/lib/release";
import { isSameSitePost } from "@/lib/same-site";

const bodySchema = z.object({ action: z.string().min(1).max(40) });

const noStore = { "Cache-Control": "no-store" };

/**
 * A button on a phone notification (spec 008, AC-3.8; research R7;
 * contracts/routes.md `POST /api/notifications/[id]/action`): the service
 * worker posts `{ action }` with the person's session. It does what the
 * same button in the app does.
 *
 * Answers:
 * - 200 `{ message }`: done, said in the person's language;
 * - 409 `{ message }`: it no longer applies (taken, already paid), and
 *   nothing changed;
 * - 400 a bad body; 401 signed out (the worker opens the link instead);
 *   403 another site; 404 not theirs, unknown, a button it doesn't offer,
 *   or notifications not released.
 */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  if (!(await isReleased("notifications"))) return new NextResponse(null, { status: 404 });
  // The worker's fetch always says where it came from; a post without Origin isn't it.
  if (request.headers.get("origin") === null || !isSameSitePost(request.headers)) {
    return new NextResponse(null, { status: 403 });
  }
  const user = await getSession();
  if (!user) return new NextResponse(null, { status: 401, headers: noStore });
  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return new NextResponse(null, { status: 400 });

  const id = z.uuid().safeParse((await context.params).id);
  if (!id.success) return new NextResponse(null, { status: 404 });
  const outcome = await actOnNotification(user, id.data, body.data.action);
  if (outcome.status === "not-found") return new NextResponse(null, { status: 404 });
  if (outcome.status === "done") {
    // What the action notified (an answer to whoever asked) goes right away.
    const current = await getMembership();
    if (current) {
      sendHouseAfterResponse(current.house.id);
      // Accepting or taking an appointment puts it in their calendar (spec 013).
      syncHouseCalendarsAfterResponse(current.house.id);
    }
  }
  return NextResponse.json(
    { message: outcome.message },
    { status: outcome.status === "done" ? 200 : 409, headers: noStore },
  );
}
