import { z } from "zod";

import type { GoogleFailure } from "../rules/failure";
import { GoogleCallError } from "./google-client";

/**
 * One request to Google and what its answer means, for the two clients that
 * make them: http.ts (the export and the calendar) and sheet-reader.ts (the
 * import, which only reads). Specs 011, 013 and 015.
 *
 * - Each try has 20 seconds. A 429 or 5xx answer is tried twice more, after
 *   growing waits, when the caller says it may be.
 * - What goes wrong becomes a `GoogleCallError`: what kind it is and a short
 *   code. Google's message text and the tokens stay in here.
 */
const TIME_LIMIT_MS = 20_000;
export const WAITS_MS = [1_000, 3_000];

export type HttpOptions = { timeLimitMs?: number; waitsMs?: readonly number[] };

/** The file is Google's to name; the database checks the same shape. */
export const fileIdSchema = z.string().regex(/^[A-Za-z0-9_-]{20,100}$/);

/** An error of the Sheets, Drive or Calendar addresses. */
const apiErrorSchema = z.object({
  error: z.object({
    errors: z.array(z.object({ reason: z.string().optional() })).default([]),
    details: z.array(z.object({ reason: z.string().optional() })).default([]),
  }),
});

/**
 * Google answers 403 for many things: a full Drive, too much at once, an API
 * that's off in Homi's Google project, or no reason at all. Forgetting the
 * person's access can't be undone, so only these reasons mean it's lost;
 * a 403 that isn't listed is temporary.
 */
const ACCESS_LOST = new Set(["ACCESS_TOKEN_SCOPE_INSUFFICIENT", "insufficientPermissions"]);
/** The access is fine, but not to this one file any more: as good as gone. */
const FILE_LOST = new Set(["appNotAuthorizedToFile", "insufficientFilePermissions"]);

/** Which answers may be tried again. */
export type Repeat = "whenBusy" | "whenNothingWasDone" | "never";
export const isBusy = (status: number) => status === 429 || status >= 500;
const mayRepeat: Record<Repeat, (status: number) => boolean> = {
  whenBusy: isBusy,
  whenNothingWasDone: (status) => status === 429 || status === 503,
  never: () => false,
};

export type Answer = { status: number; body: unknown };
export type Send = (url: string, init: RequestInit, repeat: Repeat) => Promise<Answer>;

export function sender({
  timeLimitMs = TIME_LIMIT_MS,
  waitsMs = WAITS_MS,
}: HttpOptions = {}): Send {
  /** One call, with its retries. Returns the last answer, whatever its status. */
  async function send(
    url: string,
    init: RequestInit,
    repeat: Repeat,
  ): Promise<{ status: number; body: unknown }> {
    for (let attempt = 0; ; attempt++) {
      const answer = await sendOnce(url, init);
      const wait = waitsMs[attempt];
      if (!mayRepeat[repeat](answer.status) || wait === undefined) return answer;
      await pause(wait);
    }
  }

  async function sendOnce(url: string, init: RequestInit) {
    try {
      const response = await fetch(url, {
        ...init,
        cache: "no-store",
        // Google's addresses don't redirect; a token must not follow one.
        redirect: "error",
        signal: AbortSignal.timeout(timeLimitMs),
      });
      const text = await response.text();
      return { status: response.status, body: parseJson(text) };
    } catch (error) {
      // The original error is dropped: it can name the address called.
      const late = error instanceof Error && error.name === "TimeoutError";
      throw new GoogleCallError("temporary", late ? "timeout" : "network");
    }
  }

  return send;
}

export const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** What a refused Sheets, Drive or Calendar call means (spec 011, research R9; spec 013, R7). */
export function apiError(status: number, body: unknown): GoogleCallError {
  const error = apiErrorSchema.safeParse(body).data?.error;
  const reasons = [...(error?.errors ?? []), ...(error?.details ?? [])].flatMap(
    ({ reason }) => reason ?? [],
  );
  const code = shortCode(reasons[0]) ?? `http_${status}`;
  let kind: GoogleFailure = "temporary";
  if (status === 404 || status === 410) kind = "gone";
  else if (status === 401) kind = "access_lost";
  else if (status === 403) {
    if (reasons.some((reason) => ACCESS_LOST.has(reason))) kind = "access_lost";
    else if (reasons.some((reason) => FILE_LOST.has(reason))) kind = "gone";
  }
  return new GoogleCallError(kind, code, status);
}

/** Google's own error name as a code we can store, or null when it isn't one. */
export function shortCode(name: string | undefined): string | null {
  const code = name?.replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase();
  return code && /^[a-z0-9_]{1,40}$/.test(code) ? code : null;
}

export function check<T>(schema: z.ZodType<T>, answer: unknown): T {
  const parsed = schema.safeParse(answer);
  // Zod's own error could quote the answer, tokens included.
  if (!parsed.success) throw new GoogleCallError("temporary", "unexpected_answer");
  return parsed.data;
}

export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
