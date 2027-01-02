/**
 * Stand-ins for Telegram and the AI service on this computer (spec 016), so the
 * assistant can be tried without a bot, a key or a phone.
 *
 *   npm run fake:telegram            (then npm run dev in another terminal)
 *   npm run fake:telegram -- --port 3103 --ai-port 3104 --app http://localhost:3100
 *
 * Open the address it prints to write to the bot. The fake AI understands the
 * made-up messages of tests/assistant/messages.ts, which the page suggests, and
 * nothing else. Everything is forgotten when it stops. Written in plain
 * TypeScript that Node 24 runs directly (no build step).
 */
import { parseArgs } from "node:util";

import { MESSAGES } from "../tests/assistant/messages.ts";
import { startFakeAi } from "../tests/fakes/ai-server.ts";
import { startFakeTelegram } from "../tests/fakes/telegram-server.ts";
import { FAKE_AI_PORT, FAKE_TELEGRAM_PORT } from "./setup-local.ts";

const { values } = parseArgs({
  options: {
    port: { type: "string" },
    "ai-port": { type: "string" },
    app: { type: "string" },
  },
});
const {
  TELEGRAM_BOT_TOKEN: token,
  TELEGRAM_BOT_USERNAME: username,
  TELEGRAM_WEBHOOK_SECRET: secret,
  NEXT_PUBLIC_APP_URL: appUrl,
} = process.env;

try {
  if (!token || !secret) {
    throw new Error("The assistant's settings are missing. Run npm run setup:local first.");
  }
  const app = values.app ?? appUrl ?? "http://localhost:3000";
  const ai = await startFakeAi({ port: Number(values["ai-port"] ?? FAKE_AI_PORT) });
  const telegram = await startFakeTelegram({
    port: Number(values.port ?? FAKE_TELEGRAM_PORT),
    token,
    username,
    secret,
    webhookUrl: new URL("/api/telegram", app).toString(),
    examples: MESSAGES.map(({ text }) => text),
  });
  console.log(`Fake Telegram is at ${telegram.url}, and the fake AI at ${ai.url}.`);
  console.log(`Messages go to ${app}. Stop both with Ctrl+C.`);
} catch (error) {
  console.error(
    (error as { code?: string }).code === "EADDRINUSE"
      ? "Can't start: something already uses the port. Is it running in another terminal?"
      : error instanceof Error
        ? error.message
        : error,
  );
  process.exit(1);
}
