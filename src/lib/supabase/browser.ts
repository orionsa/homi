"use client";

import { createBrowserClient } from "@supabase/ssr";

/**
 * Supabase in the browser, for sign-in steps that must run there. The two
 * values are public by design (contracts/environment.md); row-level security
 * and decision #34 keep household data out of reach of this client.
 */
export function createSupabaseBrowserClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY must be set.");
  }
  return createBrowserClient(url, anonKey);
}
