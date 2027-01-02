/**
 * The server log (spec 001, AC-7.7, FR-047; research R13).
 *
 * Everything the app writes to its log goes through `log`, which removes
 * personal data and secrets first: email addresses, sign-in tokens (JWTs,
 * "Bearer …", Supabase keys), passwords, cookies and the password in a
 * database connection string. Values under names such as `password`,
 * `token`, `cookie` or `authorization` are removed whole.
 *
 * Each entry is one line of JSON, which Vercel's log viewer can search.
 * Works in every server runtime (no Node-only imports).
 */

export const REDACTED = "[redacted]";

/** Names whose values are always removed, wherever they appear. */
const SECRET_NAME = /pass(word)?|secret|token|cookie|authorization|api[-_]?key|session|jwt/i;

/** Patterns of sensitive text inside a string, each replaced with REDACTED. */
const SENSITIVE_TEXT: [RegExp, string][] = [
  // JSON Web Tokens: three dot-separated parts, the first two starting "eyJ".
  [/\beyJ[\w-]*\.eyJ[\w-]*\.[\w-]*/g, REDACTED],
  // Supabase's new-style keys.
  [/\bsb_(?:secret|publishable)_[\w-]+/g, REDACTED],
  // "Bearer <token>" (an Authorization header copied into a message).
  [/\bBearer\s+[\w.~+/=-]+/gi, `Bearer ${REDACTED}`],
  // Google's access and refresh tokens, one-time codes and client secrets (spec 011).
  [/\bya29\.[\w.-]+/g, REDACTED],
  [/(?<![\w/.:])[14]\/\/?0[\w-]{10,}/g, REDACTED],
  [/\bGOCSPX-[\w-]+/g, REDACTED],
  // A Telegram bot's token, which is part of every Bot API address (spec 016).
  [/\b(?:bot)?\d{3,20}:[A-Za-z0-9_-]{20,}/g, REDACTED],
  // Google's API keys, as AI Studio makes them (spec 016).
  [/\bAIza[\w-]{20,}/g, REDACTED],
  // What Google sends back with the person: the code and the signed state.
  [/(\/google\/callback\?)[^\s"']+/g, `$1${REDACTED}`],
  // The password in a connection string (between the user name's colon and the @).
  [/(\b[a-z][\w+.-]*:\/\/[^:/\s@]+:)[^@\s]+@/gi, `$1${REDACTED}@`],
  // name=value or name: value where the name looks secret (query strings,
  // cookies such as sb-…-auth-token=…, "password: …").
  [
    /([\w-]*(?:pass(?:word)?|secret|token|cookie|session|api[-_]?key|jwt)[\w-]*["']?\s*[=:]\s*["']?)[^\s;&,"']+/gi,
    `$1${REDACTED}`,
  ],
  // Email addresses.
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, REDACTED],
  // An invite link's token, in an address such as "/join/<token>" (spec 002,
  // contracts/routes.md: the app never logs it).
  [/(\/join\/)[^/?#\s"']+/g, `$1${REDACTED}`],
];

/** Removes personal data and secrets from a piece of text. */
export function redactText(text: string): string {
  return SENSITIVE_TEXT.reduce((result, [pattern, replacement]) => {
    return result.replace(pattern, replacement);
  }, text);
}

/** Removes personal data and secrets from any value, however deeply nested. */
export function redact(value: unknown, seen: WeakSet<object> = new WeakSet()): unknown {
  if (typeof value === "string") return redactText(value);
  if (value instanceof Error) return describeError(value);
  if (value === null || typeof value !== "object") return value;
  if (seen.has(value)) return "[circular]";
  seen.add(value);
  if (Array.isArray(value)) return value.map((item) => redact(item, seen));
  return Object.fromEntries(
    Object.entries(value).map(([name, item]) => [
      name,
      SECRET_NAME.test(name) ? REDACTED : redact(item, seen),
    ]),
  );
}

export type ErrorDescription = {
  name: string;
  message: string;
  /** Next.js's reference for an error in a page; the same value is in the browser. */
  digest?: string;
  stack?: string;
  cause?: unknown;
};

/** An error's useful parts, with personal data and secrets removed. */
export function describeError(error: unknown): ErrorDescription {
  if (!(error instanceof Error)) return { name: "NonError", message: redactText(String(error)) };
  const digest = "digest" in error ? String(error.digest) : undefined;
  return {
    name: error.name,
    message: redactText(error.message),
    ...(digest ? { digest } : {}),
    ...(error.stack ? { stack: redactText(error.stack) } : {}),
    ...(error.cause !== undefined ? { cause: redact(error.cause) } : {}),
  };
}

type Level = "info" | "warn" | "error";

function write(level: Level, message: string, details?: Record<string, unknown>): void {
  const entry = JSON.stringify({
    level,
    time: new Date().toISOString(),
    message: redactText(message),
    ...(details ? (redact(details) as Record<string, unknown>) : {}),
  });
  // The only place the app writes to the console.
  console[level](entry);
}

/**
 * The app's logger. `message` says what happened in plain words; `details`
 * holds the facts (ids, paths, the error). Both are redacted.
 */
export const log = {
  info: (message: string, details?: Record<string, unknown>) => write("info", message, details),
  warn: (message: string, details?: Record<string, unknown>) => write("warn", message, details),
  error: (message: string, details?: Record<string, unknown>) => write("error", message, details),
};

/** One console argument, redacted. Errors become text, as the console would print them. */
function redactArgument(argument: unknown): unknown {
  if (typeof argument === "string") return redactText(argument);
  if (argument instanceof Error) {
    const { name, message, stack, digest } = describeError(argument);
    return [stack ?? `${name}: ${message}`, digest ? `digest: ${digest}` : ""]
      .filter(Boolean)
      .join("\n");
  }
  if (argument !== null && typeof argument === "object") return redact(argument);
  return argument;
}

const PATCHED = Symbol.for("homi.redactedConsole");

/**
 * Makes everything printed on the server's console redacted, not only what
 * goes through `log`: Next.js prints a failed page's error itself, and
 * libraries print their own warnings. Called once when the server starts
 * (src/instrumentation.ts); calling it again changes nothing.
 */
export function redactConsole(target: Console = console): void {
  const marked = target as Console & { [PATCHED]?: true };
  if (marked[PATCHED]) return;
  for (const level of ["log", "info", "warn", "error", "debug"] as const) {
    const original = target[level].bind(target);
    target[level] = (...args: unknown[]) => original(...args.map(redactArgument));
  }
  marked[PATCHED] = true;
}
