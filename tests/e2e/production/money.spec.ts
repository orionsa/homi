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
  "/money/settings/budgets",
  "/setup/money",
];

/** Signs the member in on the production-mode copy, as the app would (see above). */
async function signInMember(
  context: import("@playwright/test").BrowserContext,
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

test("003 AC-9.5 money addresses are not found while finance is off", async ({
  page,
  context,
  member,
  baseURL,
}) => {
  test.setTimeout(90_000);
  await signInMember(context, member, baseURL!);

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

// Spec 009 (AC-8.5): Budgets needs `dashboard` as well as `finance`. Both
// are off here, as they are in production until the owner turns them on.
// (Production tests share one database and run side by side, so they never
// turn `finance` on; that money settings leaves out the Budgets row while
// only `dashboard` is off is checked on the code, in
// src/app/(app)/(shell)/money/release-gate.test.ts.)
test("009 AC-8.5 with dashboard off, Budgets isn't in money settings and its address is page not found", async ({
  page,
  context,
  member,
  baseURL,
}) => {
  await signInMember(context, member, baseURL!);
  for (const path of ["/money/settings/budgets", "/money/settings"]) {
    await page.goto(path);
    await expect(
      page.getByRole("heading", { name: /הדף לא נמצא|Page not found/ }),
      path,
    ).toBeVisible();
  }
  await expect(page.locator('a[href="/money/settings/budgets"]')).toHaveCount(0);
});

// Spec 009, T015 (AC-8.5): a category's page needs `dashboard` too; with
// both switches off, as in production until the owner turns them on, it's
// "page not found". (That it needs `dashboard` on its own is checked on the
// page's code in src/app/(app)/(shell)/money/release-gate.test.ts.)
test("009 AC-8.5 with dashboard off, a category's page is page not found", async ({
  page,
  context,
  member,
  baseURL,
}) => {
  await signInMember(context, member, baseURL!);
  for (const path of [
    "/money/categories/00000000-0000-4000-8000-000000000000",
    "/money/categories/00000000-0000-4000-8000-000000000000?month=2027-03",
  ]) {
    await page.goto(path);
    await expect(
      page.getByRole("heading", { name: /הדף לא נמצא|Page not found/ }),
      path,
    ).toBeVisible();
  }
});

// Spec 009, T017 (AC-8.5): the year view needs `dashboard` too.
test("009 AC-8.5 with dashboard off, the year view is page not found", async ({
  page,
  context,
  member,
  baseURL,
}) => {
  await signInMember(context, member, baseURL!);
  for (const path of ["/money/year", "/money/year?year=2027"]) {
    await page.goto(path);
    await expect(
      page.getByRole("heading", { name: /הדף לא נמצא|Page not found/ }),
      path,
    ).toBeVisible();
  }
});

// Spec 009, T018 (AC-8.5): the whole of the `dashboard` switch in one place.
// Production keeps `finance` and `notifications` off too, so each address is
// "page not found" and nothing of the dashboard shows elsewhere. (What each
// page does with only `dashboard` off is checked on the code in
// src/app/(app)/(shell)/money/release-gate.test.ts, and budget alerts in
// tests/integration/budget-alerts.test.ts.)
test("009 AC-8.5 with dashboard off there's no dashboard, category page, year view, tag chart, Budgets, budget alert setting or Today section", async ({
  page,
  context,
  member,
  baseURL,
}) => {
  test.setTimeout(90_000);
  await signInMember(context, member, baseURL!);
  for (const path of [
    "/money",
    "/money?month=2027-03&compare=year",
    "/money/categories/00000000-0000-4000-8000-000000000000",
    "/money/year",
    "/money/tags/00000000-0000-4000-8000-000000000000",
    "/money/settings/budgets",
    "/profile/notifications",
  ]) {
    await page.goto(path);
    await expect(
      page.getByRole("heading", { name: /הדף לא נמצא|Page not found/ }),
      path,
    ).toBeVisible();
  }
  await page.goto("/profile");
  await expect(page.getByText(/התראות תקציב|Budget alerts/)).toHaveCount(0);
  await page.goto("/");
  await expect(page.getByText(member.displayName)).toBeVisible();
  await expect(page.getByTestId("today-budget")).toHaveCount(0);
  await expect(page.locator('a[href^="/money"]')).toHaveCount(0);
});
