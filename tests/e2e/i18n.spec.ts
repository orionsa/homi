import { expect, test } from "./fixtures";
import { openAsMember } from "./helpers";

// Spec 001, T009. Each project's browser language (he-IL or en-US) is sent as
// the Accept-Language header, as a real phone would. Before sign-in the app is
// in Hebrew whatever that is (docs/product/ui-ux.md); signed in, the member's
// language, which the `member` fixture sets from the project.

function expected(locale: string | undefined) {
  return locale === "en-US"
    ? {
        lang: "en",
        dir: "ltr",
        notFoundTitle: "Page not found",
        home: "Back to home",
      }
    : {
        lang: "he",
        dir: "rtl",
        notFoundTitle: "הדף לא נמצא",
        home: "חזרה לדף הבית",
      };
}

test("AC-1.3 before sign-in, pages are in Hebrew, right-to-left, whatever the browser's language", async ({
  browser,
}) => {
  for (const locale of ["he-IL", "en-US", "fr-FR"]) {
    const context = await browser.newContext({ locale });
    const page = await context.newPage();
    for (const path of ["/dev/ui", "/sign-in"]) {
      await page.goto(path);
      await expect(page.locator("html"), `${locale} ${path}`).toHaveAttribute("lang", "he");
      await expect(page.locator("html"), `${locale} ${path}`).toHaveAttribute("dir", "rtl");
    }
    await expect(page.getByRole("button", { name: "כניסה", exact: true })).toBeVisible();
    await context.close();
  }
});

test("AC-7.7 page-not-found is friendly and translated", async ({ page, member }, testInfo) => {
  const want = expected(testInfo.project.use.locale);
  // Under /dev/ (public), so it shows the page-not-found screen rather than sign-in.
  const response = await openAsMember(page, member, "/dev/no-such-page");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: want.notFoundTitle })).toBeVisible();
  await expect(page.getByRole("link", { name: want.home })).toHaveAttribute("href", "/");
});
