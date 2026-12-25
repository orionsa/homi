import { expect, type BrowserContext } from "@playwright/test";
import { createServerClient } from "@supabase/ssr";

/** Signs the member in on the production-mode copy, as the app would (production offers
 * only Google sign-in, so the session is made with Supabase's own library). */
export async function signInMember(
  context: BrowserContext,
  member: { email: string; password: string },
  baseURL: string,
) {
  const cookies: { name: string; value: string }[] = [];
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => [],
        setAll: (set: { name: string; value: string }[]) => {
          cookies.push(...set);
        },
      },
    },
  );
  const { error } = await supabase.auth.signInWithPassword({
    email: member.email,
    password: member.password,
  });
  expect(error).toBeNull();
  await context.addCookies(cookies.map(({ name, value }) => ({ name, value, url: baseURL })));
}
