import { expect, test } from "../fixtures";
import { runJob } from "../notifications-browser";
import { signInMember } from "./sign-in-member";

// Spec 011 (AC-6.7): on the production-mode build, with `export` off as it is
// until the owner turns it on. `finance`, `notifications` and `houses` are off
// there too, so their screens aren't found at all; that `export` alone hides
// the settings row, the page, the offer and the notification setting is
// checked on the code, in src/app/(app)/(shell)/money/release-gate.test.ts.
// This copy has no Google settings either; that the switch alone closes the
// Google addresses and stops the job is in tests/integration
// (google-connect.test.ts, google-refresh.test.ts).
test("011 AC-6.7 with export off there is no trace of it, and no refresh runs", async ({
  page,
  context,
  member,
  baseURL,
}) => {
  await signInMember(context, member, baseURL!);
  const trace = page.getByText(/Google Sheets/);
  const link = page.locator('a[href^="/money/export"]');
  const notFound = page.getByRole("heading", { name: /הדף לא נמצא|Page not found/ });

  for (const path of [
    "/money/export",
    "/money/export?connect=cancelled",
    // Where the row, the offer and the notification setting would be.
    "/money/settings",
    "/settings/house",
    "/profile/notifications",
  ]) {
    await page.goto(path);
    await expect(notFound, path).toBeVisible();
    await expect(trace, path).toHaveCount(0);
    await expect(link, path).toHaveCount(0);
  }
  for (const path of ["/", "/profile"]) {
    await page.goto(path);
    await expect(page.getByTestId("page-body"), path).toBeVisible();
    await expect(trace, path).toHaveCount(0);
    await expect(link, path).toHaveCount(0);
  }
  for (const path of ["/google/connect", "/google/callback?code=x&state=y"]) {
    const answer = await context.request.get(path, { maxRedirects: 0 });
    expect(answer.status(), path).toBe(404);
  }
  // The job answers, and has nothing to do.
  await runJob(baseURL!, "google-sheets-refresh");
});
