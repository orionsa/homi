import "server-only";

import { createHash, timingSafeEqual } from "node:crypto";

import type { Env } from "@/lib/env";
import { log } from "@/lib/log";
import {
  assistantSetup,
  handleUpdate,
  httpAi,
  httpTelegram,
  updateSchema,
  type Bot,
} from "@/modules/assistant";

/** Telegram's own messages are far smaller; nothing bigger is read. */
const MAX_BODY = 200_000;

const answer = (status: number) =>
  Response.json({ ok: status === 200 }, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Whether a call carries the webhook's secret (spec 016, AC-5.3). In constant
 * time, as job secrets are (src/lib/jobs/secret.ts): hashed first, so the
 * lengths are the same.
 */
export function isWebhookSecret(given: string | null, secret: string): boolean {
  const hash = (text: string) => createHash("sha256").update(text).digest();
  return timingSafeEqual(hash(given ?? ""), hash(secret)) && given !== null;
}

/**
 * `POST /api/telegram` (spec 016, contracts/assistant.md; research R5): one call
 * for each message or button press, never more. The secret is checked before
 * anything else, the body included. `onSaved` sends notifications and updates
 * calendars after the answer.
 */
export async function handleTelegramRequest(
  request: Request,
  {
    env,
    onSaved,
    replace,
  }: {
    env: Env;
    onSaved: (houseId: string) => void;
    /** Only for tests. */
    replace?: Partial<Bot>;
  },
): Promise<Response> {
  const setup = assistantSetup(env);
  const given = request.headers.get("x-telegram-bot-api-secret-token");
  // Without settings nobody has the secret, and there's nothing here.
  if (!setup) return answer(404);
  if (!isWebhookSecret(given, setup.telegram.webhookSecret)) return answer(401);

  try {
    const body = await request.text();
    const update = updateSchema.safeParse(body.length > MAX_BODY ? null : parsed(body));
    if (!update.success) {
      // Trying again wouldn't change it, so Telegram isn't asked to. Never the body itself.
      log.warn("A call from Telegram had an unknown shape.");
      return answer(200);
    }
    const handled = await handleUpdate(
      {
        telegram: httpTelegram(setup.telegram),
        ai: httpAi(setup.ai),
        appUrl: env.appUrl,
        onlyReleased: env.HOMI_ENV === "production",
        ...replace,
      },
      update.data,
    );
    if (handled.savedIn) onSaved(handled.savedIn);
    return answer(handled.status);
  } catch (error) {
    log.error("A Telegram message couldn't be handled; Telegram will send it again.", { error });
    return answer(500);
  }
}

function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
