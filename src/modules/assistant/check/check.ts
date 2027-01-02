import { expect, it } from "vitest";

import { parseEnv } from "@/lib/env";
import { AiError, httpAi } from "../client/ai";
import { assistantSetup } from "../client/settings";
import { INSTRUCTIONS, messageText } from "../reading/prompt";
import type { Reading } from "../reading/schema";
import { planOf } from "../rules/plan";

import { isRight, wrongAmounts } from "../../../../tests/assistant/compare";
import { MESSAGES, NOW, TIME_ZONE } from "../../../../tests/assistant/messages";
import { NAMES, summaryOf } from "./summary";

/**
 * How well the AI in your settings reads household messages (spec 016, SC-001;
 * research R3):
 *
 *   npm run assistant:check
 *
 * Sends the whole made-up set, slowly enough for a free allowance, and prints
 * each mistake and the score. Needs the assistant's settings in .env.local.
 * Nothing is saved anywhere, and no key is printed. Run it before changing the
 * AI service or model: at least 90% has to be right, and no amount wrong.
 *
 * AI_CHECK_PAUSE_MS changes the pause between messages (6 seconds).
 * It runs on the test runner only because that one can load the app's own code.
 */
const PAUSE_MS = Number(process.env.AI_CHECK_PAUSE_MS ?? 6_000);
/** After "too many requests": most free allowances count by the minute. */
const WAIT_MS = 30_000;
const TRIES = 4;

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

it("the AI in the settings reads the set of household messages", async () => {
  const setup = assistantSetup(parseEnv(process.env));
  if (!setup) {
    throw new Error("The assistant's settings aren't in .env.local (docs/runbooks/assistant.md).");
  }
  if (setup.ai.baseUrl.startsWith("http://")) {
    console.log("These settings point at the fake AI, so the score says nothing about a real one.");
  }
  const ai = httpAi(setup.ai);
  const now = new Date(NOW);

  async function read(message: string): Promise<Reading> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await ai.read({
          instructions: INSTRUCTIONS,
          text: messageText({ names: NAMES, message, question: null, now, timeZone: TIME_ZONE }),
        });
      } catch (error) {
        const isBusy =
          error instanceof AiError &&
          (error.reason === "over_limit" || error.reason === "unavailable");
        if (!isBusy || attempt === TRIES) throw error;
        await wait(WAIT_MS);
      }
    }
  }

  let right = 0;
  let invented = 0;
  const took: number[] = [];
  for (const [index, { text, expect: expected, or }] of MESSAGES.entries()) {
    if (index > 0) await wait(PAUSE_MS);
    const started = Date.now();
    let got: string[];
    try {
      const reading = await read(text);
      got = summaryOf(planOf(reading, { names: NAMES, message: text, now, timeZone: TIME_ZONE }));
    } catch (error) {
      if (!(error instanceof AiError)) throw error;
      if (error.reason === "refused" || error.reason === "over_limit") {
        throw new Error(
          `Stopped after ${index} messages (${right} right): ${error.message}. ${
            error.reason === "refused"
              ? "Check AI_BASE_URL, AI_API_KEY and AI_MODEL."
              : "The allowance is used up; try again tomorrow or with another model."
          }`,
          { cause: error },
        );
      }
      got = [`no answer: ${error.reason}`];
    }
    took.push(Date.now() - started);
    const wrong = wrongAmounts(expected, got);
    invented += wrong.length;
    if (isRight(expected, got, or) && wrong.length === 0) {
      right++;
      continue;
    }
    console.log(
      [`\n✗ ${text}`, `  expected: ${expected.join(" | ")}`, `  got:      ${got.join(" | ")}`].join(
        "\n",
      ),
    );
  }

  const score = Math.round((right / MESSAGES.length) * 100);
  const typical = took.sort((a, b) => a - b)[Math.floor(took.length * 0.9)]!;
  console.log(
    `\n${setup.ai.model}: ${right} of ${MESSAGES.length} right (${score}%), ${invented} wrong amounts. 9 of 10 answers within ${(typical / 1000).toFixed(1)} seconds.`,
  );
  expect(invented, "amounts nobody wrote").toBe(0);
  expect(score, "percent right").toBeGreaterThanOrEqual(90);
});
