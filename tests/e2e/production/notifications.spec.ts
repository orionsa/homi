import { createServerClient } from "@supabase/ssr";

import { expect, test } from "../fixtures";

// Spec 008 (AC-7.4): on a production-mode build (HOMI_ENV=production,
// playwright.config.ts "production-mode") with the `notifications` switch off,
// as it is until the product owner turns it on, nothing of notifications is
// shown to a signed-in member. Each task of spec 008 adds what it builds here;
// T017 checks the whole feature. That nothing is enqueued while the switch is
// off is checked in tests/integration/notifications-enqueue.test.ts.
//
// Production offers only Google sign-in, so the member's session is made with
// Supabase's own library against the local test login and handed to the
// browser as the same cookies the app would set (as in tasks.spec.ts).

const NOTIFICATIONS_ADDRESSES = [
  "/setup/notifications",
  "/profile/notifications",
  "/notifications",
];

test("008 AC-7.4 with notifications off there's no step, no bell, no list and no Notifications in the profile", async ({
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

  // Home: no install step on the checklist.
  await page.goto("/");
  await expect(page.getByText(member.displayName)).toBeVisible();
  await expect(page.locator('a[href="/setup/notifications"]')).toHaveCount(0);
  await expect(
    page.getByText(/להתקין ולהפעיל התראות|Install and turn on notifications/),
  ).toHaveCount(0);
  // No bell in the frame (T008).
  await expect(page.getByTestId("notification-bell")).toHaveCount(0);

  // The profile: no way to notification settings.
  await page.goto("/profile");
  await expect(page.locator('a[href="/profile/notifications"]')).toHaveCount(0);

  for (const path of NOTIFICATIONS_ADDRESSES) {
    await page.goto(path);
    await expect(
      page.getByRole("heading", { name: /הדף לא נמצא|Page not found/ }),
      path,
    ).toBeVisible();
  }

  // The worker's "read" address answers "not found" too (T008).
  const read = await page.request.post("/api/notifications/read", {
    data: { id: crypto.randomUUID() },
    headers: { Origin: new URL(baseURL!).origin },
  });
  expect(read.status()).toBe(404);
});
