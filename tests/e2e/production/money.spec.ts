import { createServerClient } from "@supabase/ssr";

import { expect, test } from "../fixtures";

// Spec 003, T025 (AC-9.5): on a production-mode build (HOMI_ENV=production,
// playwright.config.ts "production-mode") with the `finance` switch off, as
// it is until the product owner turns it on, every money address answers
// "page not found" and the home screen offers no money, even to a signed-in
// member of a house.
//
// Production offers only Google sign-in, so the member's session is made
// with Supabase's own library against the local test login and handed to the
// browser as the same cookies the app would set.

const MONEY_ADDRESSES = [
  "/money",
  "/money?month=2027-03",
  "/money/expenses/new",
  "/money/expenses/00000000-0000-4000-8000-000000000000",
  "/money/expenses/00000000-0000-4000-8000-000000000000/refund",
  "/money/refunds/00000000-0000-4000-8000-000000000000",
  "/money/income",
  "/money/income/new",
  "/money/income/entries/00000000-0000-4000-8000-000000000000",
  "/money/income/recurring/00000000-0000-4000-8000-000000000000",
  "/money/bills",
  "/money/bills/new",
  "/money/bills/00000000-0000-4000-8000-000000000000",
  "/money/bills/00000000-0000-4000-8000-000000000000/2027-03",
  "/money/tags",
  "/money/tags/00000000-0000-4000-8000-000000000000",
  "/money/settings",
  "/money/settings/categories",
  "/money/settings/categories/00000000-0000-4000-8000-000000000000",
  "/money/settings/stores",
  "/money/settings/deleted",
  "/setup/money",
];

test("003 AC-9.5 money addresses are not found while finance is off", async ({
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

  // Signed in: home shows the member's house, and no money.
  await page.goto("/");
  await expect(page.getByText(member.displayName)).toBeVisible();
  await expect(page.getByRole("link", { name: /^(כסף|Money)$/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /^(הוצאה|Expense)$/ })).toHaveCount(0);
  await expect(page.getByText(/בסיס הכסף|money basics/i)).toHaveCount(0);

  for (const path of MONEY_ADDRESSES) {
    await page.goto(path);
    await expect(
      page.getByRole("heading", { name: /הדף לא נמצא|Page not found/ }),
      path,
    ).toBeVisible();
  }
});
