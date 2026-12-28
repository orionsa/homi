import { expect, test } from "../fixtures";
import { runJob } from "../notifications-browser";
import { signInMember } from "./sign-in-member";

// Spec 013 (AC-6.8): on the production-mode build, with `calendar` off as it
// is until the owner turns it on. `tasks` is off there too; that `calendar`
// alone hides the card and the page is checked on the code, in
// src/app/(app)/(shell)/profile/release-gate.test.ts. This copy has no Google
// settings either; that the switches alone close the Google addresses is in
// tests/integration/google-calendar-connect.test.ts.
test("013 AC-6.8 with calendar off there is no trace of it, and nothing is synced", async ({
  page,
  context,
  member,
  baseURL,
}) => {
  await signInMember(context, member, baseURL!);
  const trace = page.getByText(/Google Calendar/);
  const link = page.locator('a[href^="/profile/google-calendar"]');

  await page.goto("/profile");
  await expect(page.getByTestId("page-body")).toBeVisible();
  await expect(trace).toHaveCount(0);
  await expect(link).toHaveCount(0);

  for (const path of [
    "/profile/google-calendar",
    "/profile/google-calendar?connect=cancelled",
    // Where the setting would be, once notifications are on.
    "/profile/notifications",
  ]) {
    await page.goto(path);
    await expect(
      page.getByRole("heading", { name: /הדף לא נמצא|Page not found/ }),
      path,
    ).toBeVisible();
    await expect(trace, path).toHaveCount(0);
  }
  for (const path of ["/google/connect?for=calendar", "/google/callback?code=x&state=y"]) {
    const answer = await context.request.get(path, { maxRedirects: 0 });
    expect(answer.status(), path).toBe(404);
  }
  // The job still answers: removing calendars doesn't wait for a switch. That it
  // syncs nothing is in tests/integration/google-calendar-changes.test.ts.
  await runJob(baseURL!, "google-calendar-sync");
});
