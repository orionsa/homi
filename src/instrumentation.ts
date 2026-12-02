import type { Instrumentation } from "next";

import { describeError, log, redactConsole } from "@/lib/log";

/**
 * When the server starts: everything it prints is redacted from then on,
 * including Next.js's own report of a failed page (AC-7.7).
 */
export function register(): void {
  redactConsole();
}

/**
 * Logs every unexpected server error (spec 001, AC-7.7): a page, a server
 * action, an API route or the request proxy. The person sees the friendly
 * error page (src/app/error.tsx); the details go to the server log, through
 * the redacting logger.
 *
 * Only the address's path is logged, not its query string or headers, which
 * can hold tokens or personal data.
 */
export const onRequestError: Instrumentation.onRequestError = (error, request, context) => {
  log.error("Request failed", {
    method: request.method,
    path: request.path.split("?")[0],
    route: context.routePath,
    routeType: context.routeType,
    error: describeError(error),
  });
};
