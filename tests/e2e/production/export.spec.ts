import { expect, test } from "../fixtures";
import { signInMember } from "./sign-in-member";

// Spec 011 (AC-6.7): on the production-mode build, with `export` off as it is
// until the owner turns it on. `finance` is off there too; that `export`
// alone hides the row and the page is checked on the code, in
// src/app/(app)/(shell)/money/release-gate.test.ts. This copy has no Google
// settings either; that the switch alone closes the Google addresses is in
// tests/integration/google-connect.test.ts.
test("011 AC-6.7 with export off there is no settings row, and the export and Google addresses are not found", async ({
  page,
  context,
  member,
  baseURL,
}) => {
  await signInMember(context, member, baseURL!);
  for (const path of ["/money/export", "/money/export?connect=cancelled", "/money/settings"]) {
    await page.goto(path);
    await expect(
      page.getByRole("heading", { name: /הדף לא נמצא|Page not found/ }),
      path,
    ).toBeVisible();
  }
  await expect(page.locator('a[href="/money/export"]')).toHaveCount(0);
  for (const path of ["/google/connect", "/google/callback?code=x&state=y"]) {
    const answer = await context.request.get(path, { maxRedirects: 0 });
    expect(answer.status(), path).toBe(404);
  }
});

// The notifications screen is off there too; that `export` alone hides the
// setting is checked on the code, in release-gate.test.ts.
test("011 AC-6.7 with export off there is no Google Sheets export setting", async ({
  page,
  context,
  member,
  baseURL,
}) => {
  await signInMember(context, member, baseURL!);
  await page.goto("/profile/notifications");
  await expect(page.getByRole("heading", { name: /הדף לא נמצא|Page not found/ })).toBeVisible();
  await page.goto("/profile");
  await expect(page.getByText(/ייצוא ל־Google Sheets|Google Sheets export/)).toHaveCount(0);
});

// House settings is off there too (`houses`); that the offer needs both
// `finance` and `export` is checked on the code, in release-gate.test.ts.
test("011 AC-6.7 with export off the delete screen has no offer", async ({
  page,
  context,
  member,
  baseURL,
}) => {
  await signInMember(context, member, baseURL!);
  await page.goto("/settings/house");
  await expect(page.getByRole("heading", { name: /הדף לא נמצא|Page not found/ })).toBeVisible();
  await expect(page.locator('a[href="/money/export"]')).toHaveCount(0);
});
