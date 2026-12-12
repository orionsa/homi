import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import { parseEnv } from "@/lib/env";

/**
 * Supabase on the server, for sign-in and sessions (research R3). Sessions
 * live in secure cookies; @supabase/ssr leaves them readable by the page,
 * which its browser client relies on (spec 005, research R2). Data is never
 * read through this client:
 * use withUserTransaction (decision #21, #34).
 */
export async function createSupabaseServerClient() {
  const cookieStore = await cookies();
  const env = parseEnv(process.env);
  return createServerClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (cookiesToSet) => {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Called while rendering a page, where cookies can't be written.
          // The request proxy refreshes sessions, so nothing is lost.
        }
      },
    },
  });
}
