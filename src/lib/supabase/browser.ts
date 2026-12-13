"use client";

import { createBrowserClient } from "@supabase/ssr";

/**
 * Supabase in the browser, for sign-in steps that must run there and for
 * live updates (spec 005, research R2). The two values are public by design
 * (contracts/environment.md); row-level security and decision #34 keep
 * household data out of reach of this client.
 *
 * Live updates: the client reads the session from the sign-in cookies and
 * hands its access token to Realtime, and again each time the token is
 * renewed (supabase-js does this on sign-in and on every refresh). Realtime
 * checks who may listen on a house's channel when a phone joins and at each
 * renewal (migration 0016).
 */
export function createSupabaseBrowserClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY must be set.");
  }
  return createBrowserClient(url, anonKey);
}
