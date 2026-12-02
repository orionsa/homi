import { expect, test } from "./fixtures";
import { openAsMember } from "./helpers";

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
