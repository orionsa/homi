import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { startFakeTelegram } from "../tests/fakes/telegram-server";
import { main, webhookFor } from "./telegram-webhook.ts";

// Spec 016, AC-6.5: pointing the bot at Homi, and stopping it at once.

const secret = "made-up-".repeat(8);
const token = `1234:${"made_up_".repeat(4)}`;
let telegram: Awaited<ReturnType<typeof startFakeTelegram>>;
let settings: Record<string, string>;

beforeEach(async () => {
  telegram = await startFakeTelegram({
    token,
    secret,
    webhookUrl: "http://127.0.0.1:1/api/telegram",
    username: "made_up_bot",
  });
  settings = {
    TELEGRAM_BOT_TOKEN: token,
    TELEGRAM_BOT_USERNAME: "made_up_bot",
    TELEGRAM_WEBHOOK_SECRET: secret,
    TELEGRAM_API_URL: telegram.url,
  };
});
afterEach(() => telegram.close());

const lastCall = () => telegram.calls.at(-1)!;

describe("telegram-webhook", () => {
  it("016 AC-6.5 connects the bot to an address, for the calls Homi handles only", async () => {
    const said = await main(["connect", "https://homi.example"], settings);
    expect(said).toBe("@made_up_bot now calls https://homi.example/api/telegram");
    expect(lastCall()).toEqual({
      method: "setWebhook",
      body: {
        url: "https://homi.example/api/telegram",
        secret_token: secret,
        max_connections: 4,
        allowed_updates: ["message", "callback_query", "my_chat_member"],
      },
    });
  });

  it("016 AC-6.5 stops it with one command", async () => {
    expect(await main(["stop"], settings)).toContain("calls nothing now");
    expect(lastCall().method).toBe("deleteWebhook");
  });

  it("016 AC-6.5 never prints the address's secret part", async () => {
    const bypass = "made-up-bypass";
    const said = await main(["connect", "https://homi.example"], {
      ...settings,
      VERCEL_AUTOMATION_BYPASS_SECRET: bypass,
    });
    expect(said).not.toContain(bypass);
    expect(lastCall().body).toMatchObject({
      url: `https://homi.example/api/telegram?x-vercel-protection-bypass=${bypass}`,
    });
  });

  it("016 AC-6.5 refuses the other bot's key, a missing setting and a bad address", async () => {
    await expect(
      main(["stop"], { ...settings, TELEGRAM_BOT_USERNAME: "homi_bot" }),
    ).rejects.toThrow("The key belongs to @made_up_bot");
    expect(telegram.calls.every(({ method }) => method === "getMe")).toBe(true);
    await expect(main(["stop"], {})).rejects.toThrow("TELEGRAM_BOT_TOKEN is missing");
    await expect(main(["connect"], settings)).rejects.toThrow("Say where");
    await expect(main(["x"], settings)).rejects.toThrow("Use npm run");
    expect(() => webhookFor("homi", settings)).toThrow("isn't an address");
    expect(() => webhookFor("http://homi.example", { TELEGRAM_WEBHOOK_SECRET: secret })).toThrow(
      "https://",
    );
  });
});
