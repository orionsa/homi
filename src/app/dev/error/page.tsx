import { notFound } from "next/navigation";
import { connection } from "next/server";

/**
 * Fails on purpose, so the friendly error page can be seen and tested
 * (AC-7.7). Local and test only: in production this address doesn't exist.
 */
export default async function DeliberateErrorPage(): Promise<never> {
  // Render on each request, never at build time.
  await connection();
  if (process.env.HOMI_ENV === "production") notFound();
  throw new Error("Deliberate failure from /dev/error (technical detail that must stay hidden)");
}
