import { expect, test } from "./fixtures";
import { isHebrew, openAsMember } from "./helpers";

// Spec 004: the public homepage and privacy page that Google needs before it
// lets any Google account sign in (docs/product/privacy.md "Public pages").

test("004 AC-1.1 signed out, the main address is a Hebrew homepage with Sign in and Privacy", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "he");
  await expect(page.getByRole("heading", { name: "Homi" })).toBeVisible();
  await expect(page.getByRole("link", { name: "פרטיות" })).toHaveAttribute("href", "/privacy");
  await page.getByRole("link", { name: "כניסה" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("004 AC-1.2 signed in, the main address is still the app", async ({ page, member }) => {
  await openAsMember(page, member, "/");
  // The member's own home, with their name, not the public homepage.
  await expect(page.getByText(member.displayName).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "כניסה", exact: true })).toHaveCount(0);
  await page.goto("/welcome");
  await expect(page).toHaveURL(/\/$/);
});

test("004 AC-2.1 the privacy page opens signed out, in Hebrew, with every section", async ({
  page,
}) => {
  await page.goto("/privacy");
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByRole("heading", { name: "מדיניות פרטיות" })).toBeVisible();
  for (const section of [
    "מה הומי אוספת",
    "מי רואה את המידע",
    "מה הומי אף פעם לא עושה",
    "מי שומר ומעבד את המידע",
    "יומנים וגיבויים",
    "הזכויות שלך",
    "יצירת קשר",
  ]) {
    await expect(page.getByRole("heading", { name: section })).toBeVisible();
  }
  // 004 AC-2.3: the address from the setting (playwright.config.ts), as an email link.
  await expect(page.getByRole("link", { name: "privacy@example.com" })).toHaveAttribute(
    "href",
    "mailto:privacy@example.com",
  );
});

test("004 AC-2.2 a signed-in member sees the privacy page in their own language", async ({
  page,
  member,
}, testInfo) => {
  const hebrew = isHebrew(testInfo.project.use.locale);
  await openAsMember(page, member, "/privacy");
  await expect(
    page.getByRole("heading", { name: hebrew ? "מדיניות פרטיות" : "Privacy policy" }),
  ).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", hebrew ? "he" : "en");
});

test("004 AC-5.1 the terms page opens signed out, in Hebrew, with every section", async ({
  page,
}) => {
  await page.goto("/terms");
  await expect(page).toHaveURL(/\/terms$/);
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByRole("heading", { name: "תנאי שימוש" })).toBeVisible();
  for (const section of [
    "איזה מין פרויקט זה",
    "מי רשאי להשתמש בהומי",
    "הומי ניתנת כמות שהיא (AS IS)",
    "האחריות שלכם",
    "הגבלת אחריות",
    "שירותים של אחרים",
    "שינויים וסיום",
    "הדין החל ויישוב מחלוקות",
    "כללי",
    "יצירת קשר",
  ]) {
    await expect(page.getByRole("heading", { name: section })).toBeVisible();
  }
  await expect(page.getByRole("link", { name: "privacy@example.com" })).toHaveAttribute(
    "href",
    "mailto:privacy@example.com",
  );
  await expect(page.getByRole("link", { name: "מדיניות הפרטיות" })).toHaveAttribute(
    "href",
    "/privacy",
  );
  // The switch works here too (AC-4.1).
  await page.getByRole("button", { name: "English" }).click();
  await expect(page).toHaveURL(/\/terms$/);
  await expect(page.getByRole("heading", { name: "Terms of use" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Limitation of liability" })).toBeVisible();
});

test("004 AC-5.2 a signed-in member sees the terms in their own language", async ({
  page,
  member,
}, testInfo) => {
  const hebrew = isHebrew(testInfo.project.use.locale);
  await openAsMember(page, member, "/terms");
  await expect(
    page.getByRole("heading", { name: hebrew ? "תנאי שימוש" : "Terms of use" }),
  ).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", hebrew ? "he" : "en");
});

test("004 AC-5.3 the homepage and sign-in link to the terms, and sign-in says signing in is agreeing", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "תנאי שימוש" })).toHaveAttribute("href", "/terms");
  await page.goto("/sign-in");
  await expect(page.getByText("הכניסה מהווה הסכמה")).toBeVisible();
  await expect(page.getByRole("link", { name: "תנאי השימוש" })).toHaveAttribute("href", "/terms");
  await expect(page.getByRole("link", { name: "מדיניות הפרטיות" })).toHaveAttribute(
    "href",
    "/privacy",
  );
});

test("the privacy page names the push services, in Hebrew and English (spec 008, FR-019)", async ({
  page,
}) => {
  await page.goto("/privacy");
  await expect(
    page.getByText(/שירותי ההתראות של Apple, Google, Mozilla או Microsoft/),
  ).toBeVisible();
  await expect(page.getByText(/מוצפנת למכשיר שלך בלבד/)).toBeVisible();
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.getByText(/Apple, Google, Mozilla or Microsoft push services/)).toBeVisible();
  await expect(page.getByText(/encrypted for your device only/)).toBeVisible();
});

test("011 AC-6.8 the privacy page says what Drive access allows, what is exported and how to stop it", async ({
  page,
}) => {
  await page.goto("/privacy");
  for (const part of [
    /רק בקבצים שהיא יוצרת שם/,
    /את כל הכסף של הבית/,
    /כדי להפסיק, מנתקים את Google Drive/,
  ]) {
    await expect(page.getByText(part)).toBeVisible();
  }
  await page.getByRole("button", { name: "English" }).click();
  for (const part of [
    /only the files it creates there, never your other files/,
    /holds all of the house's money/,
    /To stop, disconnect Google Drive/,
  ]) {
    await expect(page.getByText(part)).toBeVisible();
  }
});

test("013 AC-6.9 the privacy page says what calendar access allows, what is sent and how to stop it", async ({
  page,
}) => {
  await page.goto("/privacy");
  for (const part of [
    /ויכולה להשתמש רק בו, ואף פעם לא ביומנים האחרים שלך/,
    /את השמות, הזמנים והמקומות של הפגישות והאירועים שלך/,
    /כדי להפסיק, מנתקים את Google Calendar/,
  ]) {
    await expect(page.getByText(part)).toBeVisible();
  }
  await page.getByRole("button", { name: "English" }).click();
  for (const part of [
    /can use only that one, never your other calendars/,
    /the titles, times and locations of your appointments and events/,
    /To stop, disconnect Google Calendar/,
  ]) {
    await expect(page.getByText(part)).toBeVisible();
  }
});

test("the service worker is served to anyone, as JavaScript, never cached (spec 008, R2)", async ({
  request,
}) => {
  const response = await request.get("/sw.js", { maxRedirects: 0 });
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toMatch(/javascript/);
  expect(response.headers()["cache-control"]).toMatch(/no-cache/);
  expect(response.headers()["service-worker-allowed"]).toBe("/");
  expect(await response.text()).toContain('addEventListener("push"');
});

test("004 AC-4.1 before sign-in, the language switch changes and remembers the language", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "English" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await page.getByRole("link", { name: "Privacy" }).click();
  await expect(page.getByRole("heading", { name: "Privacy policy" })).toBeVisible();
  await page.goto("/sign-in?next=%2Fprofile");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  // Back to Hebrew, from the sign-in page, keeping where it returns to.
  await page.getByRole("button", { name: "עברית" }).click();
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fprofile$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "he");
});

test("004 AC-4.2 signed in, the member's saved language wins over the visitor's choice", async ({
  page,
  member,
}, testInfo) => {
  const hebrew = isHebrew(testInfo.project.use.locale);
  await openAsMember(page, member, "/");
  // A visitor's choice of the member's other language, left in the browser.
  await page
    .context()
    .addCookies([
      { name: "homi-language", value: hebrew ? "en" : "he", url: new URL(page.url()).origin },
    ]);
  await page.goto("/privacy");
  await expect(page.locator("html")).toHaveAttribute("lang", hebrew ? "he" : "en");
  await expect(page.getByRole("button", { name: hebrew ? "English" : "עברית" })).toHaveCount(0);
});
