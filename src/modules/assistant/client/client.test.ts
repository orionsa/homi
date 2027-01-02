import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";

import { afterEach, describe, expect, it } from "vitest";

import { readingJsonSchema } from "../reading/schema";
import { AiError, httpAi } from "./ai";
import { assistantSetup } from "./settings";
import { httpTelegram, TelegramError } from "./telegram";

// Spec 016, AC-6.1, AC-5.7 and FR-014: the two outside services, over real HTTP.

const KEY = ["made", "up", "key"].join("-");
type Answer = { status?: number; body?: unknown; text?: string; location?: string; never?: true };

let close: (() => Promise<void>) | undefined;
afterEach(async () => close?.());

/** A service that gives these answers in turn, the last one again and again. */
async function service(...answers: Answer[]) {
  const asked: { url?: string; headers: IncomingMessage["headers"]; body: string }[] = [];
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => (body += String(chunk)));
    request.on("end", () => {
      asked.push({ url: request.url, headers: request.headers, body });
      const answer = answers[Math.min(asked.length, answers.length) - 1]!;
      if (answer.never) return;
      response.writeHead(
        answer.status ?? 200,
        answer.location ? { Location: answer.location } : {},
      );
      response.end(answer.text ?? JSON.stringify(answer.body));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  close = () =>
    new Promise((resolve) => {
      server.close(() => resolve());
      server.closeAllConnections();
    });
  return { asked, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}

const NOTHING = { answersQuestion: false, things: [] };
const says = (content: string): Answer => ({ body: { choices: [{ message: { content } }] } });

describe("the AI", () => {
  const ai = (url: string, timeLimitMs = 5000) =>
    httpAi({ baseUrl: url, apiKey: KEY, model: "any-model", providerName: "Any" }, { timeLimitMs });
  const ask = { instructions: "rules", text: "message" };
  const reasonOf = (reading: Promise<unknown>) =>
    reading.then(
      () => "no error",
      (error: unknown) => (error instanceof AiError ? error.reason : error),
    );

  it("016 FR-014 speaks the common chat-completions form, with the settings' model and key", async () => {
    const { url, asked } = await service(says(JSON.stringify(NOTHING)));
    expect(await ai(url).read(ask)).toEqual(NOTHING);
    expect(asked[0]!.url).toBe("/chat/completions");
    expect(asked[0]!.headers.authorization).toBe(`Bearer ${KEY}`);
    expect(JSON.parse(asked[0]!.body)).toEqual({
      model: "any-model",
      messages: [
        { role: "system", content: "rules" },
        { role: "user", content: "message" },
      ],
      response_format: {
        type: "json_schema",
        json_schema: { name: "reading", strict: true, schema: readingJsonSchema() },
      },
    });
  });

  it("016 FR-014 the schema is plain JSON Schema: every field required, nothing else allowed", () => {
    const check = (schema: unknown): void => {
      if (Array.isArray(schema)) return schema.forEach(check);
      if (schema === null || typeof schema !== "object") return;
      const { type, properties, required, additionalProperties } = schema as {
        type?: string;
        properties?: object;
        required?: string[];
        additionalProperties?: boolean;
      };
      if (type === "object" && properties) {
        expect([...(required ?? [])].sort()).toEqual(Object.keys(properties).sort());
        expect(additionalProperties).toBe(false);
      }
      Object.values(schema).forEach(check);
    };
    check(readingJsonSchema());
  });

  it("016 AC-6.1 JSON in a code block is read, anything else isn't", async () => {
    const fenced = await service(says(`\`\`\`json\n${JSON.stringify(NOTHING)}\n\`\`\``));
    expect(await ai(fenced.url).read(ask)).toEqual(NOTHING);
    await close!();
    const extra = await service(says(JSON.stringify({ ...NOTHING, run: "delete" })));
    expect(await reasonOf(ai(extra.url).read(ask))).toBe("nonsense");
    expect(extra.asked).toHaveLength(2);
  });

  it("016 AC-6.1 busy once is tried once more; over the limit or a wrong key isn't", async () => {
    const busy = await service({ status: 503, body: {} }, says(JSON.stringify(NOTHING)));
    expect(await ai(busy.url).read(ask)).toEqual(NOTHING);
    await close!();
    for (const [status, reason] of [
      [429, "over_limit"],
      [401, "refused"],
      [404, "refused"],
    ] as const) {
      const { url, asked } = await service({ status, body: { error: KEY } });
      expect(await reasonOf(ai(url).read(ask))).toBe(reason);
      expect(asked).toHaveLength(1);
      await close!();
    }
  });

  it("016 AC-6.1 gives up in time, both tries together", async () => {
    const { url } = await service({ never: true });
    const from = Date.now();
    expect(await reasonOf(ai(url, 200).read(ask))).toBe("slow");
    expect(Date.now() - from).toBeLessThan(1500);
  });

  it("016 AC-5.7 a redirect isn't followed, so the key goes nowhere else", async () => {
    const other = await service(says(JSON.stringify(NOTHING)));
    const closeOther = close!;
    const first = await service({ status: 307, location: other.url, body: {} });
    expect(await reasonOf(ai(first.url).read(ask))).toBe("unavailable");
    expect(other.asked).toHaveLength(0);
    await closeOther();
  });
});

describe("Telegram", () => {
  const telegram = (url: string) => httpTelegram({ token: KEY, apiUrl: url });
  const hello = { text: "hi", buttons: [] };

  it("016 AC-6.1 someone who blocked the bot is no error; anything else is", async () => {
    const blocked = await service({ status: 403, body: { ok: false } });
    expect(await telegram(blocked.url).send(5, hello)).toBeNull();
    await close!();
    const busy = await service({ status: 429, body: { ok: false, description: KEY } });
    await expect(telegram(busy.url).send(5, hello)).rejects.toMatchObject({ status: 429 });
  });

  it("016 AC-5.7 its errors never hold the address, which has the key in it", async () => {
    const nowhere = telegram("http://127.0.0.1:1");
    const error = await nowhere.send(5, hello).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(TelegramError);
    const all = `${String(error)} ${(error as Error).stack} ${JSON.stringify(error)} ${String((error as Error).cause)}`;
    expect(all).not.toContain(KEY);
    expect(all).not.toContain("127.0.0.1");
  });

  it("016 AC-2.10 sends plain text: no formatting, and no previews of links", async () => {
    const { url, asked } = await service({ body: { ok: true, result: { message_id: 7 } } });
    expect(await telegram(url).send(5, { text: "<b>*x*", buttons: [] })).toBe(7);
    const body = JSON.parse(asked[0]!.body) as Record<string, unknown>;
    expect(body.text).toBe("<b>*x*");
    expect(body).not.toHaveProperty("parse_mode");
    expect(body.link_preview_options).toEqual({ is_disabled: true });
  });
});

describe("the settings", () => {
  const all = {
    TELEGRAM_BOT_TOKEN: KEY,
    TELEGRAM_BOT_USERNAME: "a_bot",
    TELEGRAM_WEBHOOK_SECRET: KEY,
    AI_BASE_URL: "https://ai.example/v1/",
    AI_API_KEY: KEY,
    AI_MODEL: "m",
    AI_PROVIDER_NAME: "P",
  };

  it("016 FR-014 no assistant until all seven are there", () => {
    expect(assistantSetup(all)).toMatchObject({
      telegram: { apiUrl: "https://api.telegram.org" },
      ai: { baseUrl: "https://ai.example/v1" },
    });
    for (const name of Object.keys(all)) {
      expect(assistantSetup({ ...all, [name]: undefined }), name).toBeNull();
    }
  });
});
