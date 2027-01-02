import { syncHouseCalendarsAfterResponse } from "@/lib/calendar/sync-after";
import { parseEnv } from "@/lib/env";
import { sendHouseAfterResponse } from "@/lib/notifications/send-after";
import { handleTelegramRequest } from "@/lib/telegram/handler";

// The bot's webhook: Telegram calls it once for each message and button press
// (spec 016; src/lib/telegram/handler.ts). Never cached, and left out of the
// request proxy (src/proxy.ts).
export const dynamic = "force-dynamic";
// Reading a message takes at most 30 seconds (AC-6.1); the rest is saving and answering.
export const maxDuration = 60;

export async function POST(request: Request): Promise<Response> {
  return handleTelegramRequest(request, {
    env: parseEnv(process.env),
    onSaved: (houseId) => {
      sendHouseAfterResponse(houseId);
      syncHouseCalendarsAfterResponse(houseId);
    },
  });
}
