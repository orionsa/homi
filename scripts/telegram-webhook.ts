/**
 * Tells Telegram where Homi is, or to stop calling it (spec 016, AC-6.5;
 * docs/runbooks/assistant.md):
 *
 *   npm run telegram:connect -- https://<the address>
 *   npm run telegram:stop
 *
 * For the bot whose settings are in the environment or .env.local. It prints the
 * bot's name and the address, never a key. A preview or test address behind
 * Vercel's protection also needs VERCEL_AUTOMATION_BYPASS_SECRET, which goes to
 * Telegram as part of the address and is never printed. Written in plain
 * TypeScript that Node 24 runs directly (no build step).
 */
import { fileURLToPath } from "node:url";

// Straight from its file: the module's index can't be loaded without a build.
import { callTelegram, TelegramError } from "../src/modules/assistant/client/telegram.ts";

type Settings = Record<string, string | undefined>;

/** What Telegram is told. Four at once is plenty, and keeps a flood small (research R5). */
export function webhookFor(address: string, settings: Settings) {
  let url: URL;
  try {
    url = new URL("/api/telegram", address);
  } catch {
    throw new Error("That isn't an address. Write it in full, starting with https://");
  }
  if (url.protocol !== "https:" && !settings.TELEGRAM_API_URL) {
    throw new Error("Telegram only calls addresses that start with https://");
  }
  const secret = settings.TELEGRAM_WEBHOOK_SECRET;
  if (!secret) throw new Error("TELEGRAM_WEBHOOK_SECRET is missing (docs/runbooks/assistant.md).");
  const shown = url.toString();
  if (settings.VERCEL_AUTOMATION_BYPASS_SECRET) {
    url.searchParams.set("x-vercel-protection-bypass", settings.VERCEL_AUTOMATION_BYPASS_SECRET);
  }
  return {
    shown,
    body: {
      url: url.toString(),
      secret_token: secret,
      max_connections: 4,
      allowed_updates: ["message", "callback_query", "my_chat_member"],
    },
  };
}

export async function main([command, address]: string[], settings: Settings): Promise<string> {
  const token = settings.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("TELEGRAM_BOT_TOKEN is missing (docs/runbooks/assistant.md).");
  const bot = { token, apiUrl: settings.TELEGRAM_API_URL || "https://api.telegram.org" };
  const { username } = (await callTelegram(bot, "getMe", {})) as { username: string };
  if (settings.TELEGRAM_BOT_USERNAME && settings.TELEGRAM_BOT_USERNAME !== username) {
    throw new Error(
      `The key belongs to @${username}, but TELEGRAM_BOT_USERNAME says @${settings.TELEGRAM_BOT_USERNAME}.`,
    );
  }
  switch (command) {
    case "connect": {
      if (!address) throw new Error("Say where: npm run telegram:connect -- https://<the address>");
      const { shown, body } = webhookFor(address, settings);
      await callTelegram(bot, "setWebhook", body);
      return `@${username} now calls ${shown}`;
    }
    case "stop":
      await callTelegram(bot, "deleteWebhook", {});
      return `@${username} calls nothing now. Messages get no answer until you connect it again.`;
    default:
      throw new Error("Use npm run telegram:connect -- https://<the address>, or telegram:stop.");
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2), process.env)
    .then(console.log)
    .catch((error: unknown) => {
      console.error(
        error instanceof TelegramError && (error.status === 401 || error.status === 404)
          ? "Telegram doesn't know this key. Copy TELEGRAM_BOT_TOKEN from BotFather again."
          : error instanceof Error
            ? error.message
            : "It didn't work.",
      );
      process.exitCode = 1;
    });
}
