import { createServerClient } from "@supabase/ssr";

import { expect, test } from "../fixtures";

// Spec 008 (AC-7.4): on a production-mode build (HOMI_ENV=production,
// playwright.config.ts "production-mode") with the `notifications` switch off,
// as it is until the product owner turns it on, nothing of notifications is
// shown to a signed-in member: no install step, bell, list, personal or house
// settings, and the worker's addresses answer "not found". Reminder fields
// live on the task and event forms, which answer "not found" too while
// `tasks` is off (tests/e2e/production/tasks.spec.ts); their pages pass the
// reminder choices only when notifications is released. Nothing is
// sent because nothing is enqueued while the switch is off
// (tests/integration/notifications-enqueue.test.ts).
//
// Production offers only Google sign-in, so the member's session is made with
// Supabase's own library against the local test login and handed to the
// browser as the same cookies the app would set (as in tasks.spec.ts).

const NOTIFICATIONS_ADDRESSES = [
  "/setup/notifications",
  "/profile/notifications",
  "/notifications",
  "/settings/house/notifications",
];

test("008 AC-7.4 with notifications off nothing of it is shown or sent", async ({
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
  // House settings: no notification defaults.
  await page.goto("/settings/house");
  await expect(page.locator('a[href="/settings/house/notifications"]')).toHaveCount(0);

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
  // And so does a notification's button (T012).
  const act = await page.request.post(`/api/notifications/${crypto.randomUUID()}/action`, {
    data: { action: "done" },
    headers: { Origin: new URL(baseURL!).origin },
  });
  expect(act.status()).toBe(404);
});
