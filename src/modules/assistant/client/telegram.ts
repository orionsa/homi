import { z } from "zod";

import type { AssistantSetup } from "./settings";

/**
 * The few things the bot does in Telegram (spec 016, contracts/assistant.md).
 * Tests pass their own.
 */
export type BotButton = { text: string; url: string } | { text: string; press: string };
export type BotMessage = { text: string; buttons: BotButton[][] };

export interface Telegram {
  /** The new message's number, or null when the person blocked the bot or deleted the chat. */
  send(chatId: number, message: BotMessage): Promise<number | null>;
  change(chatId: number, messageId: number, message: BotMessage): Promise<void>;
  /** Takes a question's buttons away once it's answered. */
  removeButtons(chatId: number, messageId: number): Promise<void>;
  typing(chatId: number): Promise<void>;
  /** Ends the button's waiting sign, with a short text on the screen if given. */
  answerPress(pressId: string, text?: string): Promise<void>;
  leave(chatId: number): Promise<void>;
}

/** Telegram said no. Holds the method and a number only: its addresses have the bot's key in them. */
export class TelegramError extends Error {
  // Written out, so that plain Node can run this file too (scripts/telegram-webhook.ts).
  readonly method: string;
  readonly status: number | null;

  constructor(method: string, status: number | null) {
    super(`Telegram: ${method} failed (${status === null ? "no answer" : `HTTP ${status}`})`);
    this.name = "TelegramError";
    this.method = method;
    this.status = status;
  }
}

const TIME_LIMIT_MS = 10_000;

export function httpTelegram({
  token,
  apiUrl,
}: Pick<AssistantSetup["telegram"], "token" | "apiUrl">): Telegram {
  const call = (method: string, body: unknown) => callTelegram({ token, apiUrl }, method, body);
  const content = ({ text, buttons }: BotMessage) => ({
    text,
    link_preview_options: { is_disabled: true },
    reply_markup: {
      inline_keyboard: buttons.map((row) =>
        row.map((button) =>
          "url" in button
            ? { text: button.text, url: button.url }
            : { text: button.text, callback_data: button.press },
        ),
      ),
    },
  });
  return {
    async send(chatId, message) {
      try {
        const sent = await call("sendMessage", { chat_id: chatId, ...content(message) });
        return z.object({ message_id: z.int() }).parse(sent).message_id;
      } catch (error) {
        if (error instanceof TelegramError && error.status === 403) return null;
        throw error;
      }
    },
    async change(chatId, messageId, message) {
      await call("editMessageText", {
        chat_id: chatId,
        message_id: messageId,
        ...content(message),
      });
    },
    async removeButtons(chatId, messageId) {
      await call("editMessageReplyMarkup", {
        chat_id: chatId,
        message_id: messageId,
        reply_markup: { inline_keyboard: [] },
      });
    },
    async typing(chatId) {
      await call("sendChatAction", { chat_id: chatId, action: "typing" });
    },
    async answerPress(pressId, text) {
      await call("answerCallbackQuery", {
        callback_query_id: pressId,
        ...(text && { text, show_alert: true }),
      });
    },
    async leave(chatId) {
      await call("leaveChat", { chat_id: chatId });
    },
  };
}

/** One call to the Bot API, for the client above and for scripts/telegram-webhook.ts. */
export async function callTelegram(
  { token, apiUrl }: Pick<AssistantSetup["telegram"], "token" | "apiUrl">,
  method: string,
  body: unknown,
): Promise<unknown> {
  let status: number;
  let answer: unknown;
  try {
    const response = await fetch(`${apiUrl}/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      redirect: "error",
      signal: AbortSignal.timeout(TIME_LIMIT_MS),
    });
    status = response.status;
    answer = await response.json();
  } catch {
    // The error itself isn't passed on: it can hold the address.
    throw new TelegramError(method, null);
  }
  const read = z.object({ ok: z.literal(true), result: z.unknown() }).safeParse(answer);
  if (!read.success) throw new TelegramError(method, status);
  return read.data.result;
}
