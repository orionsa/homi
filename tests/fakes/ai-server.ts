/**
 * A fake AI service (spec 016, research R13): the common OpenAI-style address,
 * answering with readings it was given, so tests and local runs need no key and
 * send nothing anywhere. It reads the made-up messages of
 * tests/assistant/messages.ts; anything else is "I can't do that".
 *
 * - **Strict**: a key, the right path, a JSON schema in the request.
 * - **Told to misbehave**: `mode` makes it over its limit, failing, slow, or
 *   answering nonsense; `answerWith` gives the next answers, whatever was asked.
 * - **Looked at**: `requests` has every text it got, to prove what Homi sends.
 *
 * Written in plain TypeScript that Node 24 runs directly (no build step).
 */
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";

import { z } from "zod";

import en from "../../messages/en.json" with { type: "json" };
import he from "../../messages/he.json" with { type: "json" };
import { withLabels, type FindLabel } from "../assistant/labels.ts";
import { MESSAGES } from "../assistant/messages.ts";

const requestSchema = z.strictObject({
  model: z.string().min(1),
  messages: z.tuple([
    z.strictObject({ role: z.literal("system"), content: z.string().min(1) }),
    z.strictObject({ role: z.literal("user"), content: z.string().min(1) }),
  ]),
  response_format: z.strictObject({
    type: z.literal("json_schema"),
    json_schema: z.strictObject({
      name: z.string(),
      strict: z.literal(true),
      schema: z.looseObject({ type: z.literal("object") }),
    }),
  }),
});

export const AI_MODES = ["ok", "limit", "failing", "slow", "nonsense", "refusing"] as const;
export type AiMode = (typeof AI_MODES)[number];
export type FakeAi = Awaited<ReturnType<typeof startFakeAi>>;

const CANNOT = { answersQuestion: false, things: [{ kind: "not-supported", what: "other" }] };

export async function startFakeAi({ port = 0 }: { port?: number } = {}) {
  let mode: AiMode = "ok";
  const requests: string[] = [];
  const next: unknown[] = [];
  let held: (() => void)[] | null = null;

  function readingOf(text: string): unknown {
    if (next.length > 0) return withLabels(next.shift(), finder(text));
    const message = JSON.parse(/^The message: (.*)$/m.exec(text)![1]!) as string;
    const known = MESSAGES.find((each) => each.text === message.trim());
    return known ? withLabels(known.reading, finder(text)) : CANNOT;
  }

  const server = createServer((request, response) => {
    const answer = (status: number, body: unknown) =>
      response.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body));
    const reply = (content: string) =>
      answer(200, { choices: [{ message: { role: "assistant", content } }] });
    void (async () => {
      const body = await bodyOf(request);
      if (request.method === "GET" && request.url === "/") return answer(200, { mode });
      if (request.url === "/test/mode") {
        mode = z.enum(AI_MODES).parse(body);
        return answer(200, { mode });
      }
      if (request.method !== "POST" || request.url !== "/v1/chat/completions") {
        return answer(404, { error: "no such address" });
      }
      if (!/^Bearer \S+$/.test(request.headers.authorization ?? "")) {
        return answer(401, { error: "no key" });
      }
      const read = requestSchema.safeParse(JSON.parse(body));
      if (!read.success) return answer(400, { error: read.error.message });
      const text = read.data.messages[1].content;
      requests.push(text);
      if (held) await new Promise<void>((go) => held!.push(go));
      switch (mode) {
        case "ok":
          return reply(JSON.stringify(readingOf(text)));
        case "limit":
          return answer(429, { error: "over the limit" });
        case "failing":
          return answer(503, { error: "busy" });
        case "refusing":
          return answer(401, { error: "wrong key" });
        case "nonsense":
          return reply("Sure! I added it for you.");
        case "slow":
          // Never answers: the caller gives up.
          return;
      }
    })().catch((error: unknown) => answer(500, { error: String(error) }));
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  return {
    /** What goes in AI_BASE_URL. */
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`,
    requests,
    setMode: (wanted: AiMode) => {
      mode = wanted;
    },
    /** The next readings, names as in messages.ts ("m:נועם"), one for each request. */
    answerWith: (...readings: unknown[]) => void next.push(...readings),
    /** Keeps every answer waiting until the function it returns is called. */
    hold: () => {
      held = [];
      return () => {
        const waiting = held ?? [];
        held = null;
        for (const go of waiting) go();
      };
    },
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}

/** The labels Homi sent in this request, found by name, or by a default category's key. */
function finder(text: string): FindLabel {
  const listed = new Map<string, string>();
  for (const [, label, name] of text.matchAll(/\b([mlcs]\d+) = ("(?:[^"\\]|\\.)*")/g)) {
    listed.set(`${label![0]}:${JSON.parse(name!) as string}`, label!);
  }
  return (kind, name) => {
    const names = [name];
    for (const words of [he, en]) {
      const category = (words.financeCategories as Record<string, string>)[name];
      if (kind === "c" && category) names.push(category);
      if (kind === "l" && name === "supermarket") names.push(words.shopping.supermarketList);
    }
    return names.map((each) => listed.get(`${kind}:${each}`)).find(Boolean);
  };
}

async function bodyOf(request: IncomingMessage): Promise<string> {
  let body = "";
  for await (const chunk of request) body += String(chunk);
  return body;
}
