import type { Env } from "@/lib/env";

/**
 * The bot's and the AI's settings (spec 016, contracts/assistant.md): all
 * seven, or null where they aren't set. Then there's no assistant: its screens
 * say so and the webhook answers "not found".
 */
export type AssistantSetup = {
  telegram: { token: string; username: string; webhookSecret: string; apiUrl: string };
  ai: { baseUrl: string; apiKey: string; model: string; providerName: string };
};

const TELEGRAM_API = "https://api.telegram.org";

export function assistantSetup(
  env: Pick<
    Env,
    | "TELEGRAM_BOT_TOKEN"
    | "TELEGRAM_BOT_USERNAME"
    | "TELEGRAM_WEBHOOK_SECRET"
    | "TELEGRAM_API_URL"
    | "AI_BASE_URL"
    | "AI_API_KEY"
    | "AI_MODEL"
    | "AI_PROVIDER_NAME"
  >,
): AssistantSetup | null {
  if (
    !env.TELEGRAM_BOT_TOKEN ||
    !env.TELEGRAM_BOT_USERNAME ||
    !env.TELEGRAM_WEBHOOK_SECRET ||
    !env.AI_BASE_URL ||
    !env.AI_API_KEY ||
    !env.AI_MODEL ||
    !env.AI_PROVIDER_NAME
  ) {
    return null;
  }
  return {
    telegram: {
      token: env.TELEGRAM_BOT_TOKEN,
      username: env.TELEGRAM_BOT_USERNAME,
      webhookSecret: env.TELEGRAM_WEBHOOK_SECRET,
      apiUrl: env.TELEGRAM_API_URL ?? TELEGRAM_API,
    },
    ai: {
      baseUrl: env.AI_BASE_URL.replace(/\/+$/, ""),
      apiKey: env.AI_API_KEY,
      model: env.AI_MODEL,
      providerName: env.AI_PROVIDER_NAME,
    },
  };
}
