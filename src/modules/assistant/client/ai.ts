import { z } from "zod";

import { readingJsonSchema, readingSchema, type Reading } from "../reading/schema";
import type { AssistantSetup } from "./settings";

/**
 * The AI that reads messages (spec 016, research R2): any service with the
 * common OpenAI-style interface, chosen by settings. One request, one shape, no
 * package. Tests pass their own.
 */
export interface Ai {
  read(input: { instructions: string; text: string }): Promise<Reading>;
}

/** Why a message couldn't be read. Never holds the service's own text, which can repeat the message. */
export class AiError extends Error {
  constructor(
    readonly reason: "over_limit" | "unavailable" | "slow" | "nonsense" | "refused",
    readonly status?: number,
  ) {
    super(`AI: ${reason}${status ? ` (HTTP ${status})` : ""}`);
    this.name = "AiError";
  }
}

/** AC-6.1: for everything, the second try included. */
export const AI_TIME_LIMIT_MS = 30_000;
/** With less than this left, a second try would only be cut off. */
const WORTH_ANOTHER_TRY_MS = 5_000;

const answerSchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1),
});

export function httpAi(
  { baseUrl, apiKey, model }: AssistantSetup["ai"],
  { timeLimitMs = AI_TIME_LIMIT_MS }: { timeLimitMs?: number } = {},
): Ai {
  return {
    async read({ instructions, text }) {
      const until = Date.now() + timeLimitMs;
      const body = JSON.stringify({
        model,
        messages: [
          { role: "system", content: instructions },
          { role: "user", content: text },
        ],
        response_format: {
          type: "json_schema",
          json_schema: { name: "reading", strict: true, schema: readingJsonSchema() },
        },
      });
      const once = () => request(`${baseUrl}/chat/completions`, apiKey, body, until);
      try {
        return await once();
      } catch (error) {
        const again =
          error instanceof AiError &&
          (error.reason === "unavailable" || error.reason === "nonsense") &&
          until - Date.now() >= Math.min(WORTH_ANOTHER_TRY_MS, timeLimitMs / 2);
        if (!again) throw error;
        return once();
      }
    },
  };
}

async function request(url: string, key: string, body: string, until: number): Promise<Reading> {
  let status: number;
  let answer: string;
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body,
      // The key goes to the address in the settings and nowhere else.
      redirect: "error",
      signal: AbortSignal.timeout(Math.max(1, until - Date.now())),
    });
    status = response.status;
    answer = await response.text();
  } catch (error) {
    throw new AiError((error as Error).name === "TimeoutError" ? "slow" : "unavailable");
  }
  if (status === 429) throw new AiError("over_limit", status);
  if (status >= 500) throw new AiError("unavailable", status);
  // A wrong key, a model that doesn't exist: trying again can't help.
  if (status !== 200) throw new AiError("refused", status);

  const message = answerSchema.safeParse(parsed(answer));
  const reading = readingSchema.safeParse(
    message.success ? parsed(withoutFence(message.data.choices[0]!.message.content)) : undefined,
  );
  if (!reading.success) throw new AiError("nonsense", status);
  return reading.data;
}

/** Some models wrap JSON in a code block even when asked for JSON alone. */
const withoutFence = (text: string) =>
  text.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/, "$1");

function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
