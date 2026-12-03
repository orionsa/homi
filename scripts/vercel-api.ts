/**
 * Read-only calls to Vercel's API for the preview checks (spec 001, T023).
 *
 * Uses the `VERCEL_READ_TOKEN` GitHub secret. Only GET requests are made, and
 * nothing a call returns is printed: on failure only the HTTP status and
 * Vercel's error code are shown.
 *
 * Written in plain TypeScript that Node 24 runs directly (no build step).
 */
import { z } from "zod";

/** The Vercel project's name (not secret; it's in every preview address). */
export const VERCEL_PROJECT = "homi";

const API = "https://api.vercel.com";

const errorBody = z.object({ error: z.object({ code: z.string().optional() }).optional() });

/** GET a Vercel API path and parse the answer with `schema`. */
export async function vercelGet<T>(path: string, token: string, schema: z.ZodType<T>): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const code = errorBody.safeParse(body).data?.error?.code ?? "no error code";
    throw new Error(
      `Vercel API ${path.split("?")[0]} answered ${response.status} (${code}). ` +
        "If it's 401 or 403, the VERCEL_READ_TOKEN secret is missing, expired or for another account.",
    );
  }
  return schema.parse(body);
}

/** The token from the environment, or a clear message saying where it comes from. */
export function vercelToken(env: NodeJS.ProcessEnv = process.env): string {
  const token = env.VERCEL_READ_TOKEN;
  if (!token) {
    throw new Error(
      "VERCEL_READ_TOKEN isn't set. It's a GitHub Actions secret (and a Dependabot secret, " +
        "for Dependabot's pull requests): see docs/runbooks/accounts-setup.md, part 4.4.",
    );
  }
  return token;
}
