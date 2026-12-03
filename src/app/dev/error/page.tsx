import { notFound } from "next/navigation";
import { connection } from "next/server";

import { isProduction } from "@/lib/env";

/**
 * Fails on purpose, so the friendly error page can be seen and tested
 * (AC-7.7). Local and test only: in production this address doesn't exist.
 */
export default async function DeliberateErrorPage(): Promise<never> {
  // Render on each request, never at build time.
  await connection();
  if (isProduction(process.env)) notFound();
  // The made-up email shows the server log removing personal data (AC-7.7).
  throw new Error(
    "Deliberate failure from /dev/error for someone@example.com (technical detail that must stay hidden)",
  );
}
