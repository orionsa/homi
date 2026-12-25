import { expect, test } from "./fixtures";
import { designOf, openAsMember } from "./helpers";

// Spec 001, T029: an unexpected server error (AC-7.7). /dev/error fails on
// purpose; it exists only outside production. That the server log records the
// error without personal data is checked in src/lib/log.test.ts. Signed in,
// so the page is in the member's language (the project's: he or en).

function texts(locale: string | undefined) {
  return locale === "en-US"
    ? { dir: "ltr", title: "Something went wrong", retry: "Try again" }
    : { dir: "rtl", title: "משהו השתבש", retry: "לנסות שוב" };
}

test("AC-7.7 friendly error page", async ({ page, member }, testInfo) => {
  const want = texts(testInfo.project.use.locale);
  const response = await openAsMember(page, member, "/dev/error");
  expect(response?.status()).toBe(500);
  await expect(page.getByRole("heading", { name: want.title })).toBeVisible();
  await expect(page.getByRole("button", { name: want.retry })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("dir", want.dir);

  // No technical detail reaches the person: not on screen, not in the page's source.
  const shown = await page.locator("body").innerText();
  expect(shown).not.toMatch(/Deliberate failure|technical detail|digest|Error:|at \w+ \(/i);
  const source = (await response?.text()) ?? "";
  expect(source).not.toMatch(/Deliberate failure|someone@example\.com/);
});

// Spec 012, T003: both pages use the shared pieces in the new look, and stay
// plain in today's design. Signed out, so in Hebrew in every project.
test("012 FR-011 the error and not-found pages show their words and their button in both designs", async ({
  page,
}, testInfo) => {
  const card = page.getByTestId("centered-card");
  const cards = designOf(testInfo) === "look" ? 1 : 0;

  await page.goto("/dev/error");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("משהו השתבש");
  await expect(page.getByRole("button", { name: "לנסות שוב" })).toBeVisible();
  await expect(card).toHaveCount(cards);

  await page.goto("/dev/no-such-page");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("הדף לא נמצא");
  await expect(page.getByRole("link", { name: "חזרה לדף הבית" })).toHaveAttribute("href", "/");
  await expect(card).toHaveCount(cards);
  if (cards) {
    const button = (await page.getByRole("link", { name: "חזרה לדף הבית" }).boundingBox())!;
    expect(button.height).toBeGreaterThanOrEqual(44);
  }
});
