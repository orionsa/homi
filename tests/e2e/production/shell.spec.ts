import { createServerClient } from "@supabase/ssr";
import postgres from "postgres";

import { expect, test } from "../fixtures";

// Spec 006, T003 (AC-1.3): on a production-mode build (HOMI_ENV=production,
// playwright.config.ts "production-mode"), the navigation lists only what the
// production switches allow: Today and Profile always, the house's items with
// the `houses` switch, and no Money (it isn't on the frame until task T007,
// and `finance` is off in production). With nothing to add, there's no "+".
//
// Production offers only Google sign-in, so the member's session is made with
// Supabase's own library against the local test login and handed to the
// browser as the same cookies the app would set.

test("006 AC-1.3 the drawer follows production's switches, with no money", async ({
  page,
  context,
  member,
  baseURL,
}) => {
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
  await context.addCookies(cookies.map(({ name, value }) => ({ name, value, url: baseURL! })));

  const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  const [houses] = await sql<{ on: boolean }[]>`
    select enabled_in_production as on from platform.release_switches where feature = 'houses'`;
  await sql.end();

  await page.goto("/");
  await page.getByRole("button", { name: "תפריט" }).click();
  const drawer = page.getByTestId("nav-drawer");
  await expect(drawer).toBeVisible();
  await expect(drawer.getByRole("link")).toHaveText(
    houses?.on ? ["היום", "הגדרות הבית", "בני הבית", "פרופיל"] : ["היום", "פרופיל"],
  );
  await expect(drawer.getByRole("link", { name: "כסף" })).toHaveCount(0);
  await expect(page.locator('[data-testid^="quick-add-"]')).toHaveCount(0);
});
