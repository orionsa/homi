import { expect, test } from "@playwright/test";

// Spec 001, T009. Each project's browser language (he-IL or en-US) is sent as
// the Accept-Language header, as a real phone would.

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

test("AC-1.3 page language and direction follow the browser's language before sign-in", async ({
  page,
}, testInfo) => {
  const want = expected(testInfo.project.use.locale);
  await page.goto("/dev/ui");
  await expect(page.locator("html")).toHaveAttribute("lang", want.lang);
  await expect(page.locator("html")).toHaveAttribute("dir", want.dir);
});

test("AC-1.3 a browser in any other language gets Hebrew, right-to-left", async ({ browser }) => {
  const context = await browser.newContext({ locale: "fr-FR" });
  const page = await context.newPage();
  await page.goto("/dev/ui");
  await expect(page.locator("html")).toHaveAttribute("lang", "he");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await context.close();
});

test("AC-7.7 page-not-found is friendly and translated", async ({ page }, testInfo) => {
  const want = expected(testInfo.project.use.locale);
  // Under /dev/ (public), so it shows the page-not-found screen rather than sign-in.
  const response = await page.goto("/dev/no-such-page");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: want.notFoundTitle })).toBeVisible();
  await expect(page.getByRole("link", { name: want.home })).toHaveAttribute("href", "/");
});
