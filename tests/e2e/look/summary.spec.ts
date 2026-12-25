import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";

import { axeViolations } from "../gallery-checks";
import { hydrated, isHebrew } from "../helpers";

// Spec 012, T004: the summary card, its bars and the coloured panel, in the
// component gallery. Each test names the look, so it means the same in every
// project. What the cards count is in the screens' own tests.

const LOOKS = ["ocean", "night"] as const;
const SECTIONS = ["SummaryCard", "SummaryBars", "HeroPanel"].map(
  (code) => `section[aria-labelledby="gallery-${code}"]`,
);
const hebrewOf = (testInfo: TestInfo) => isHebrew(testInfo.project.use.locale);

async function openGallery(page: Page, testInfo: TestInfo, look: string, theme = "light") {
  const lang = hebrewOf(testInfo) ? "he" : "en";
  await page.goto(`/dev/ui?lang=${lang}&theme=${theme}&look=${look}`);
  await hydrated(page);
}

const cards = (page: Page) => page.getByTestId("summary-card");

/** Everything drawn on a card that sticks out of it, is cut, or lies over something else. */
const problemsOf = (card: Locator) =>
  card.evaluate((element) => {
    const problems: string[] = [];
    const edge = element.getBoundingClientRect();
    const drawing = element.querySelector('[aria-hidden="true"]')!;
    for (const one of drawing.querySelectorAll<HTMLElement>("*")) {
      const box = one.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) continue;
      if (box.left < edge.left - 1 || box.right > edge.right + 1 || box.bottom > edge.bottom + 1) {
        problems.push(`sticks out: ${one.textContent}`);
      }
    }
    const number = element.querySelector<HTMLElement>('[data-testid="summary-value"]')!;
    const room = number.parentElement!.getBoundingClientRect().width;
    if (number.getBoundingClientRect().width > room + 1) problems.push("the number is cut");
    const size = parseFloat(getComputedStyle(number).fontSize);
    if (number.getBoundingClientRect().height > size * 1.5) problems.push("the number wraps");
    // The parts of the card, one under the other.
    const parts = [...drawing.children].map((part) => part.getBoundingClientRect());
    parts.forEach((part, index) => {
      const next = parts[index + 1];
      if (next && next.top < part.bottom - 1) problems.push(`part ${index} is under the next one`);
    });
    return problems;
  });

test("012 AC-4.4 the summary cards are in the gallery in both looks and modes", async ({
  page,
}, testInfo) => {
  for (const look of LOOKS) {
    for (const theme of ["light", "dark"]) {
      await openGallery(page, testInfo, look, theme);
      await expect(cards(page)).toHaveCount(5);
      for (const kind of ["timeline", "columns", "share"]) {
        await expect(page.getByTestId(`summary-bars-${kind}`).first()).toBeVisible();
      }
      expect(await axeViolations(page, undefined, SECTIONS), `${look} ${theme}`).toEqual([]);
    }
  }
  // In today's design there's nothing to draw it with: the section says so.
  await openGallery(page, testInfo, "current");
  await expect(cards(page)).toHaveCount(0);
  await expect(
    page.getByText(hebrewOf(testInfo) ? "רק בעיצוב החדש." : "Only in the new look."),
  ).toHaveCount(3);
});

test("012 AC-3.7 a card is one sentence to a screen reader, and one link when it leads somewhere", async ({
  page,
}, testInfo) => {
  const hebrew = hebrewOf(testInfo);
  await openGallery(page, testInfo, "ocean");
  const sentence = hebrew
    ? "הבא: רופא שיניים, נועם בעוד 40 דקות, בשעה 08:30 בתאריך 21/12/2026, דנה."
    : "Next: Dentist, Noam in 40 minutes, at 08:30 on 21/12/2026, דנה.";
  const link = page.getByRole("link", { name: sentence, exact: true });
  await expect(link).toHaveCount(1);
  await expect(link).toHaveAttribute("href", "#gallery-SummaryCard");
  await expect(link).toMatchAriaSnapshot(`- 'link "${sentence}"'`);
  // The ring is around the whole card, in a colour that shows on the page.
  await link.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(link).toBeFocused();
  await expect(link).toHaveCSS("outline-width", "2px");
  await expect(link).toHaveCSS("outline-color", "rgb(10, 78, 107)");
});

test("012 AC-3.7 the bars run from the line's start: the right in Hebrew, the left in English", async ({
  page,
}, testInfo) => {
  await openGallery(page, testInfo, "ocean");
  // 50%, part of it estimated: solid, then hatched, then empty.
  const bars = page
    .getByTestId("summary-bars-share")
    .filter({ has: page.locator('[data-bar="hatched"]') });
  const x = async (part: string) =>
    (await bars.last().locator(`[data-bar="${part}"]`).first().boundingBox())!.x;
  const drawn = [await x("filled"), await x("hatched"), await x("empty")];
  const fromTheLeft = [...drawn].sort((a, b) => a - b);
  expect(drawn).toEqual(hebrewOf(testInfo) ? fromTheLeft.reverse() : fromTheLeft);
});

test("012 AC-3.1 a very large amount and a long title fit at 320 px, and with text at twice the size", async ({
  page,
}, testInfo) => {
  for (const { width, text } of [
    // 640 px at 200% zoom is 320 px too.
    { width: 320, text: "100%" },
    { width: 390, text: "200%" },
  ]) {
    await page.setViewportSize({ width, height: 800 });
    await openGallery(page, testInfo, "ocean");
    await page.evaluate((size) => (document.documentElement.style.fontSize = size), text);
    for (const card of await cards(page).all()) {
      expect(await problemsOf(card), `${width} px, ${text}`).toEqual([]);
    }
    const large = page.getByTestId("summary-value").filter({ hasText: "1,234,567.89" });
    await expect(large).toBeVisible();
    if (text === "100%") await expect(large).toHaveCSS("font-size", "36px");
    // Two lines, then "…".
    const title = page.getByTestId("summary-title").last();
    const lines = await title.evaluate(
      (one) => one.getBoundingClientRect().height / parseFloat(getComputedStyle(one).lineHeight),
    );
    expect(Math.round(lines)).toBe(2);
    expect(await title.evaluate((one) => one.scrollHeight > one.clientHeight)).toBe(true);
  }
});

test("012 AC-3.7 nothing on a card moves", async ({ page }, testInfo) => {
  for (const reducedMotion of ["reduce", "no-preference"] as const) {
    await page.emulateMedia({ reducedMotion });
    await openGallery(page, testInfo, "ocean");
    const moving = await cards(page).evaluateAll(
      (all) => all.flatMap((card) => card.getAnimations({ subtree: true })).length,
    );
    expect(moving, reducedMotion).toBe(0);
  }
});

test("012 AC-3.9 a period and an amount take their colours from the panel", async ({
  page,
}, testInfo) => {
  for (const look of LOOKS) {
    await openGallery(page, testInfo, look);
    const panels = page.locator(SECTIONS[2]!).getByTestId("hero-panel");
    const white = "rgb(255, 255, 255)";
    await expect(panels.first().locator("p")).toHaveCSS("color", white);
    await expect(panels.first().getByRole("link").first()).toHaveCSS("color", white);
    const field = panels.last().getByRole("textbox").first();
    await expect(field).toHaveCSS("color", white);
    // The error is on a light chip, and announced with its field as always.
    const wrong = panels.last().getByRole("textbox").last();
    await expect(wrong).toHaveAttribute("aria-invalid", "true");
    const message = page.locator(`[id="${await wrong.getAttribute("aria-describedby")}"]`);
    await expect(message).toHaveCSS("background-color", white);
    await expect(message).toHaveCSS("color", "rgb(185, 28, 28)");
  }
});
