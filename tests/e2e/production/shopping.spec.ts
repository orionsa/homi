import { createServerClient } from "@supabase/ssr";

import { seedShoppingId } from "../../../scripts/seed-shopping.ts";
import { SEED_HOUSES } from "../../../scripts/seed.ts";
import { expect, test } from "../fixtures";

// Spec 005, T020 (AC-8.4): on a production-mode build (HOMI_ENV=production,
// playwright.config.ts "production-mode") with the `shopping` switch off, as
// it is until the product owner turns it on, every shopping address answers
// "page not found", and the menu, "+", the home screen and the setup
// checklist offer no shopping, even to a signed-in member of a house with
// lists. The addresses use House A's real seeded list and trip, which the
// member can open with the switch on. (`finance` is off here too, and
// switches are shared by every test running at the same time, so this can't
// tell the two apart; that shopping needs both switches is checked in
// src/app/(app)/(shell)/shopping/release-gate.test.ts.)
//
// Production offers only Google sign-in, so the member's session is made
// with Supabase's own library against the local test login and handed to the
// browser as the same cookies the app would set (as in money.spec.ts).

const houseA = SEED_HOUSES.find((house) => house.name === "Test House A")!.id;
const LIST = seedShoppingId(houseA, "list-pharmacy");
const TRIP = seedShoppingId(houseA, "trip-l");

const SHOPPING_ADDRESSES = [
  "/shopping",
  `/shopping/lists/${LIST}`,
  `/shopping/lists/${LIST}/shop`,
  `/shopping/lists/${LIST}/finish`,
  `/shopping/lists/${LIST}/settings`,
  "/shopping/lists/new",
  "/shopping/quick/new",
  "/shopping/settings",
  "/shopping/history",
  `/shopping/history?list=${LIST}`,
  `/shopping/trips/${TRIP}`,
  "/shopping/add",
  `/shopping/add?list=${LIST}&back=/`,
  "/setup/shopping",
];

test("005 AC-8.4 shopping addresses are not found while shopping is off", async ({
  page,
  context,
  member,
  baseURL,
}) => {
  test.setTimeout(90_000);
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

  // Signed in: home shows the member's house, and no shopping anywhere.
  await page.goto("/");
  await expect(page.getByText(member.displayName)).toBeVisible();
  await expect(page.getByRole("link", { name: /^(קניות|Shopping)$/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /פריט לקנייה|Shopping item/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /פריט לקנייה|Shopping item/ })).toHaveCount(0);
  await expect(page.getByText(/בדרך לקניות|going shopping/)).toHaveCount(0);
  await expect(page.getByText(/מוצרי הקנייה הקבועים|regular shopping items/)).toHaveCount(0);
  await expect(page.locator('a[href^="/shopping"], a[href="/setup/shopping"]')).toHaveCount(0);

  for (const path of SHOPPING_ADDRESSES) {
    await page.goto(path);
    await expect(
      page.getByRole("heading", { name: /הדף לא נמצא|Page not found/ }),
      path,
    ).toBeVisible();
  }
});
