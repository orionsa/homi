import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type TestInfo } from "@playwright/test";

import { hatchTint } from "../../src/ui/hatch.ts";
import { pageBackgrounds, rgb, watchCspViolations } from "./helpers";

// Spec 001, T034: the component gallery at /dev/ui (AC-3.1 to AC-3.6).
// Its switches are in the address (/dev/ui?lang=en&theme=dark&palette=rose,
// decision #47), so these tests need no sign-in. Each project opens the
// gallery in its own language (he-IL → Hebrew, en-US → English).

/** The first set of components (contracts/ui-components.md), by their names in code. */
const COMPONENTS = [
  "Text",
  "Button",
  "IconButton",
  "Chip",
  "Avatar",
  "Card",
  "Input",
  "Checkbox",
  "BottomSheet",
  "Dialog",
  "Toast",
  "EmptyState",
  // Spec 002, T007 and T008.
  "ColorPicker",
  "PalettePicker",
  "EmojiPicker",
  "PhotoPicker",
  "Steps",
  "ChecklistCard",
  "MemberRow",
  "CoverPhoto",
  // Spec 003, T006 and T007.
  "AmountInput",
  "CategoryPicker",
  "SegmentedControl",
  "MonthSwitcher",
  "Combobox",
  "MoneyRow",
  "SummaryTiles",
  // Spec 003, T009.
  "Select",
  // Spec 006, T002.
  "NavDrawer",
  "SideNav",
  "TopBar",
  "QuickAddButton",
  "SectionTabs",
  "PageBody",
  "CenteredCard",
  // Spec 005, T007.
  "ShoppingItemRow",
  // Spec 007, T003 and T004.
  "TaskRow",
  "PhotoGrid",
  "CalendarWeek",
  "CalendarMonth",
  // Spec 007, T012.
  "EventRow",
  // Spec 007, T013.
  "PeriodSwitcher",
  // Spec 008, T007.
  "NotificationBell",
  "NotificationRow",
  // Spec 009, T009.
  "ProgressBar",
  "ShareBar",
  // Spec 009, T010.
  "PieChart",
  "TrendChart",
  "ComparisonBars",
  // Spec 010, T007.
  "DocumentRow",
  // Spec 010, T012.
  "FileRow",
] as const;

const PALETTES = ["teal", "indigo", "rose", "amber", "emerald", "slate"] as const;

/**
 * Photos in the gallery: three avatars with a photo, the photo picker's
 * sample, and the cover photo (spec 002); three in the photo grid (spec 007).
 */
const PHOTOS_IN_GALLERY = 8;

function languageOf(testInfo: TestInfo): "he" | "en" {
  return testInfo.project.use.locale === "en-US" ? "en" : "he";
}

/** Opens the gallery with these switches. */
async function openGallery(page: Page, switches: Record<string, string>) {
  const response = await page.goto(`/dev/ui?${new URLSearchParams(switches)}`);
  expect(response?.status()).toBe(200);
  // The avatars' photos have loaded (they replace the initials when they do).
  await expect(page.locator("main img")).toHaveCount(PHOTOS_IN_GALLERY);
}

const section = (page: Page, component: string) =>
  page.locator(`section[aria-labelledby="gallery-${component}"]`);

/** Runs the axe accessibility checks on the page; returns what failed, readably. */
async function axeViolations(page: Page, rules?: string[], include?: string[]) {
  // Wait for overlays to finish fading in: mid-animation colours are blends.
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every(
        (animation) =>
          animation.playState !== "running" ||
          animation.effect?.getTiming().iterations === Infinity,
      ),
  );
  let builder = new AxeBuilder({ page });
  if (rules) builder = builder.withRules(rules);
  // Only these parts of the page: the whole gallery is slow to check in WebKit.
  for (const selector of include ?? []) builder = builder.include(selector);
  const { violations } = await builder.analyze();
  return violations.map(
    (violation) =>
      `${violation.id}: ${violation.help} (${violation.nodes.map((node) => node.target.join(" ")).join(", ")})`,
  );
}

test.describe("gallery", () => {
  test("AC-3.1 gallery lists every component", async ({ page }, testInfo) => {
    const lang = languageOf(testInfo);
    const hebrew = lang === "he";
    await openGallery(page, { lang });

    for (const component of COMPONENTS) {
      await expect(section(page, component), component).toBeVisible();
      // The section's own heading (ChecklistCard has a heading of its own inside).
      await expect(
        section(page, component).getByRole("heading", { level: 2 }).first(),
      ).toBeVisible();
    }

    // NotificationBell (spec 008, AC-2.2): no number, 3, and "9+", each named by its count.
    const bells = section(page, "NotificationBell").getByTestId("notification-bell");
    await expect(bells).toHaveCount(3);
    await expect(section(page, "NotificationBell").getByTestId("notification-count")).toHaveText([
      "3",
      "9+",
    ]);
    await expect(bells.nth(1)).toHaveAccessibleName(
      hebrew ? "3 התראות שלא נקראו" : "3 unread notifications",
    );
    // The count sits at the bell's end corner: right in English, left in Hebrew.
    const bell = (await bells.nth(1).boundingBox())!;
    const count = (await bells.nth(1).getByTestId("notification-count").boundingBox())!;
    const countMiddle = count.x + count.width / 2;
    const bellMiddle = bell.x + bell.width / 2;
    expect(hebrew ? countMiddle < bellMiddle : countMiddle > bellMiddle).toBe(true);

    // Text: 6 variants × 5 tones, plus weights, a cut line, typed names, mixed
    // text and TextLink's two variants (spec 009).
    const text = section(page, "Text");
    await expect(text.getByText(hebrew ? "שלום, בית" : "Hello, home", { exact: true })).toHaveCount(
      35,
    );
    await expect(text.locator(".truncate").first()).toHaveCSS("text-overflow", "ellipsis");
    // Typed names keep their own direction whatever the page's language.
    await expect(text.locator('span[dir="auto"]')).toHaveCount(2);
    await expect(text.getByText("Netflix", { exact: false })).toBeVisible();

    // Button: 4 variants × 3 sizes, loading, disabled, with an icon, a link, full width.
    const buttons = section(page, "Button");
    for (const variant of ["default", "secondary", "ghost", "destructive"]) {
      await expect(buttons.locator(`button[data-variant="${variant}"]:enabled`)).not.toHaveCount(0);
    }
    for (const size of ["sm", "default", "lg"]) {
      await expect(buttons.locator(`[data-size="${size}"]`)).not.toHaveCount(0);
    }
    await expect(buttons.locator("[aria-busy=true]")).toHaveCount(2);
    await expect(buttons.locator("button:disabled:not([aria-busy])")).toHaveCount(4);
    await expect(
      buttons.getByRole("link", { name: hebrew ? "לראש הדף" : "To the top" }),
    ).toBeVisible();

    // IconButton: variants, sizes, disabled, directional.
    const iconButtons = section(page, "IconButton");
    await expect(iconButtons.getByRole("button", { name: hebrew ? "הוספה" : "Add" })).toHaveCount(
      8,
    );
    await expect(iconButtons.locator("button:disabled")).toHaveCount(2);

    // Chip: 5 tones, selected, icon, removable, 12 member colours.
    const chips = section(page, "Chip");
    for (const colour of Array.from({ length: 12 }, (_, index) => index + 1)) {
      await expect(chips.locator(`.bg-member-${colour}`).first()).toBeVisible();
    }
    await expect(
      chips.getByRole("button", { name: hebrew ? "הסרת דנה כהן" : "Remove דנה כהן" }),
    ).toBeVisible();

    // Avatar: initials, photos, 12 colours, a stack with "+2".
    const avatars = section(page, "Avatar");
    await expect(avatars.locator("img")).toHaveCount(3);
    await expect(avatars.getByText("+2")).toBeVisible();

    // Card: static paddings and a pressable one.
    await expect(section(page, "Card").getByRole("button")).toHaveCount(1);

    // Input: empty, filled, with an error, disabled; and a TextArea (spec 007, T006).
    const inputs = section(page, "Input");
    await expect(inputs.getByRole("textbox")).toHaveCount(5);
    await expect(inputs.locator("textarea")).toHaveCount(1);
    await expect(inputs.locator("input[aria-invalid=true]")).toHaveCount(1);
    await expect(inputs.locator("input:disabled")).toHaveCount(1);

    // Checkbox: ticked, not ticked, large, disabled.
    const checkboxes = section(page, "Checkbox").getByRole("checkbox");
    await expect(checkboxes).toHaveCount(3);
    await expect(checkboxes.nth(0)).toBeChecked();
    await expect(checkboxes.nth(1)).not.toBeChecked();
    await expect(checkboxes.nth(2)).toBeDisabled();

    // ShoppingItemRow (spec 005): four rows on the list, three in shopping
    // mode with the large checkbox (AC-2.1) and a named open button.
    const shopping = section(page, "ShoppingItemRow");
    const ticks = shopping.getByRole("checkbox");
    await expect(ticks).toHaveCount(3);
    await expect(ticks.nth(0)).not.toBeChecked();
    await expect(ticks.nth(1)).toBeChecked();
    await expect(ticks.nth(2)).toBeDisabled();
    for (const tick of await ticks.all()) {
      const box = await tick.boundingBox();
      expect(box!.width).toBeGreaterThanOrEqual(44);
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }
    await expect(
      shopping.getByRole("button", { name: hebrew ? "עריכת חלב" : "Edit Milk" }),
    ).toBeVisible();
    await expect(shopping.getByText(hebrew ? "לא הכרחי" : "Not-must")).toHaveCount(2);

    // TaskRow (spec 007, AC-4.4): six rows, each one link; "Open" on the
    // two with no assignee, the marks as text.
    const taskRows = section(page, "TaskRow").getByRole("link");
    await expect(taskRows).toHaveCount(6);
    await expect(
      section(page, "TaskRow").getByText(hebrew ? "פתוחה" : "Open", { exact: true }),
    ).toHaveCount(2);
    await expect(section(page, "TaskRow").getByText(hebrew ? "באיחור" : "Overdue")).toBeVisible();

    // EventRow (spec 007, AC-6.5): three rows, each one link, no owner or status.
    await expect(section(page, "EventRow").getByRole("link")).toHaveCount(3);

    // DocumentRow (spec 010, AC-3.2): seven rows, each one link; the state
    // in words, the car named for screen readers.
    const documentRows = section(page, "DocumentRow");
    await expect(documentRows.getByRole("link")).toHaveCount(7);
    await expect(
      documentRows.getByText(hebrew ? "במשימות הפתוחות" : "Open pool", { exact: true }),
    ).toHaveCount(2);
    await expect(
      documentRows.getByText(hebrew ? "פג לפני 3 ימים" : "expired 3 days ago"),
    ).toBeVisible();
    await expect(documentRows.getByText(hebrew ? "רכב" : "Car", { exact: true })).toHaveCount(1);

    // FileRow (spec 010, AC-1.5, AC-6.4): a PDF with Open (a new tab), Replace
    // and Remove; a photo with Open only.
    const fileRows = section(page, "FileRow");
    const open = fileRows.getByRole("link", { name: hebrew ? "פתיחה" : "Open" });
    await expect(open).toHaveCount(2);
    await expect(open.first()).toHaveAttribute("target", "_blank");
    await expect(fileRows.getByRole("button", { name: hebrew ? "החלפה" : "Replace" })).toHaveCount(
      1,
    );
    await expect(fileRows.getByRole("button", { name: hebrew ? "הסרה" : "Remove" })).toHaveCount(1);
    await expect(fileRows.getByText("1.2 MB")).toBeVisible();

    // PhotoGrid (spec 007): a photo opens full size; remove takes it away.
    const grid = section(page, "PhotoGrid");
    await grid.getByRole("button", { name: hebrew ? "תמונה 1 מתוך 2" : "Photo 1 of 2" }).click();
    const viewer = page.getByRole("dialog", { name: hebrew ? "תמונה 1 מתוך 2" : "Photo 1 of 2" });
    await expect(viewer.locator("img")).toBeVisible();
    await viewer.getByRole("button", { name: hebrew ? "סגירה" : "Close" }).click();
    await expect(viewer).toBeHidden();
    await grid.getByRole("button", { name: hebrew ? "הסרת תמונה 2" : "Remove photo 2" }).click();
    await expect(grid.locator("img")).toHaveCount(2);
    await expect(
      grid.getByRole("button", { name: hebrew ? "הוספת תמונה" : "Add photo" }),
    ).toBeVisible();

    // Overlays open from their sections; each toast tone and one with Undo.
    await expect(section(page, "BottomSheet").getByRole("button")).toHaveCount(1);
    await expect(section(page, "Dialog").getByRole("button")).toHaveCount(2);
    await expect(section(page, "Toast").getByRole("button")).toHaveCount(6);

    // EmptyState: with an action and without.
    const empty = section(page, "EmptyState");
    await expect(
      empty.getByRole("heading", { name: hebrew ? "אין עדיין משימות" : "No tasks yet" }),
    ).toBeVisible();
    await expect(
      empty.getByRole("heading", {
        name: hebrew ? "אין הוצאות החודש" : "No expenses this month",
      }),
    ).toBeVisible();
    await expect(empty.getByRole("button")).toHaveCount(1);
  });

  test("AC-3.2 mirrors in RTL", async ({ page }, testInfo) => {
    const lang = languageOf(testInfo);
    const hebrew = lang === "he";

    // The language switch: start in the other language and switch.
    await openGallery(page, { lang: hebrew ? "en" : "he" });
    await page.getByRole("button", { name: hebrew ? "עברית" : "English", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`lang=${lang}`));
    await expect(page.locator("main img")).toHaveCount(PHOTOS_IN_GALLERY);
    await expect(page.locator("html")).toHaveAttribute("lang", lang);
    await expect(page.locator("html")).toHaveAttribute("dir", hebrew ? "rtl" : "ltr");

    const layout = await page.evaluate(() => {
      const startEdge = (rect: DOMRect) =>
        document.dir === "rtl" ? Math.round(rect.right) : Math.round(rect.left);
      // Each heading's text starts at its section's start edge.
      // The gallery's own sections (a ChecklistCard has a titled section of its own inside).
      const headings = [
        ...document.querySelectorAll('main section[aria-labelledby^="gallery-"] > h2'),
      ].map((heading) => {
        const range = document.createRange();
        range.selectNodeContents(heading);
        return {
          text: heading.textContent,
          textStart: startEdge(range.getBoundingClientRect()),
          sectionStart: startEdge(heading.parentElement!.getBoundingClientRect()),
        };
      });
      // Nothing sticks out sideways, and no text is cut (except on purpose, with "…").
      const clipped = [
        ...document.querySelectorAll("main :is(h1, h2, p, span, label, legend, button, a)"),
      ]
        .filter((element) => getComputedStyle(element).textOverflow !== "ellipsis")
        // Text only for screen readers (sr-only) is a 1 × 1 box on purpose.
        .filter((element) => element.clientWidth > 1)
        .filter((element) => element.scrollWidth > element.clientWidth + 1)
        .map((element) => element.textContent);
      // Examples side by side never overlap each other.
      const overlapping: string[] = [];
      for (const row of document.querySelectorAll("main section div.flex-wrap")) {
        const boxes = [...row.children].map((child) => child.getBoundingClientRect());
        boxes.forEach((a, i) =>
          boxes.slice(i + 1).forEach((b) => {
            const overlap =
              Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
              Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
            if (overlap) overlapping.push(row.textContent ?? "");
          }),
        );
      }
      return {
        headings,
        clipped,
        overlapping,
        pageWidth: document.documentElement.scrollWidth,
        screenWidth: document.documentElement.clientWidth,
      };
    });
    // One heading per component, plus the Loader's.
    expect(layout.headings).toHaveLength(COMPONENTS.length + 1);
    for (const heading of layout.headings) {
      expect(Math.abs(heading.textStart - heading.sectionStart), heading.text!).toBeLessThanOrEqual(
        1,
      );
    }
    expect(layout.clipped).toEqual([]);
    expect(layout.overlapping).toEqual([]);
    expect(layout.pageWidth).toBeLessThanOrEqual(layout.screenWidth);

    // Directional icons point the reading way (Tailwind mirrors with `scale: -1 1`).
    for (const name of hebrew
      ? ["חזרה", "הבא", "החודש הקודם", "החודש הבא"]
      : ["Back", "Next", "Previous month", "Next month"]) {
      const icon = page.getByRole("button", { name, exact: true }).locator("svg");
      const scale = await icon.evaluate((element) => getComputedStyle(element).scale);
      if (hebrew) expect(scale, name).toBe("-1 1");
      else expect(scale, name).not.toBe("-1 1");
    }
    // A button's icon and an input's "₪" sit at the start of the line.
    const centre = async (locator: ReturnType<Page["locator"]>) => {
      const box = (await locator.boundingBox())!;
      return box.x + box.width / 2;
    };
    const back = page.getByRole("button", { name: hebrew ? "חזרה" : "Back", exact: true });
    const iconCentre = await centre(back.locator("svg"));
    const backCentre = await centre(back);
    expect(hebrew ? iconCentre > backCentre : iconCentre < backCentre).toBe(true);
    const amount = section(page, "Input").getByLabel(hebrew ? "סכום" : "Amount");
    const shekel = section(page, "Input").getByText("₪", { exact: true });
    const amountCentre = await centre(amount);
    const shekelCentre = await centre(shekel);
    expect(hebrew ? shekelCentre > amountCentre : shekelCentre < amountCentre).toBe(true);
  });

  test("AC-3.3 dark theme", async ({ page }, testInfo) => {
    const lang = languageOf(testInfo);
    const hebrew = lang === "he";
    const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    // The device is in light mode; the gallery's switch overrides it.
    await page.emulateMedia({ colorScheme: "light" });

    await openGallery(page, { lang, theme: "light" });
    await expect(page.locator("html")).toHaveClass(/\blight\b/);
    expect(await background()).toBe(rgb(pageBackgrounds(testInfo).light));
    expect(await axeViolations(page, ["color-contrast"])).toEqual([]);
    const lightCard = await section(page, "Card")
      .locator("div")
      .first()
      .evaluate((element) => getComputedStyle(element).backgroundColor);

    await page.getByRole("button", { name: hebrew ? "כהה" : "Dark", exact: true }).click();
    await expect(page).toHaveURL(/theme=dark/);
    await expect(page.locator("main img")).toHaveCount(PHOTOS_IN_GALLERY);
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    expect(await background()).toBe(rgb(pageBackgrounds(testInfo).dark));
    // Every text is readable on its background (WCAG AA), in dark too.
    expect(await axeViolations(page, ["color-contrast"])).toEqual([]);
    const darkCard = await section(page, "Card")
      .locator("div")
      .first()
      .evaluate((element) => getComputedStyle(element).backgroundColor);
    expect(darkCard).not.toBe(lightCard);
  });

  test("AC-3.4 accent palette switch", async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    const lang = languageOf(testInfo);
    const hebrew = lang === "he";

    /**
     * The palette's accent colour, the text colour on top of it, and the
     * accent's faint tint under a hatched (estimated) part (spec 009).
     */
    const accentColours = () =>
      page.evaluate((tint) => {
        const probe = document.createElement("div");
        probe.className = "bg-accent text-accent-foreground";
        probe.style.borderColor = tint;
        document.body.append(probe);
        const style = getComputedStyle(probe);
        const colours = {
          accent: style.backgroundColor,
          onAccent: style.color,
          tint: style.borderTopColor,
        };
        probe.remove();
        return colours;
      }, hatchTint("var(--accent)"));

    /** Every colour of every element in the component sections, in page order. */
    const allColours = () =>
      page.evaluate(() =>
        [...document.querySelectorAll("main section, main section *")].map((element) => {
          const style = getComputedStyle(element);
          return {
            element: `${element.tagName} ${(element.textContent ?? "").trim().slice(0, 30)}`,
            colours: [
              style.color,
              style.backgroundColor,
              style.borderTopColor,
              style.borderBottomColor,
              style.borderInlineStartColor,
              style.borderInlineEndColor,
              style.outlineColor,
              style.fill,
              style.stroke,
            ],
          };
        }),
      );

    /** The colours of the elements that must follow the accent. */
    const accentElements = async () => ({
      primaryButton: await section(page, "Button")
        .locator('button[data-variant="default"]:enabled')
        .first()
        .evaluate((element) => getComputedStyle(element).backgroundColor),
      selectedChip: await section(page, "Chip")
        .getByText(hebrew ? "השבוע" : "This week", { exact: true })
        .evaluate(
          (element) => getComputedStyle(element.closest("[class*=rounded]")!).backgroundColor,
        ),
      checkedCheckbox: await section(page, "Checkbox")
        .getByRole("checkbox")
        .first()
        .locator("span")
        .first()
        .evaluate((element) => getComputedStyle(element).backgroundColor),
      accentText: await section(page, "Text")
        .locator(".text-accent")
        .first()
        .evaluate((element) => getComputedStyle(element).color),
    });

    await page.emulateMedia({ colorScheme: "light" });
    await openGallery(page, { lang, theme: "light", look: "current", palette: "teal" });
    const teal = { accent: await accentColours(), all: await allColours() };

    for (const palette of PALETTES.slice(1)) {
      await openGallery(page, { lang, theme: "light", look: "current", palette });
      await expect(page.locator("html")).toHaveAttribute("data-palette", palette);
      const accent = await accentColours();
      expect(accent.accent, palette).not.toBe(teal.accent.accent);

      // Primary buttons, selected chips, ticked checkboxes and accent text use it…
      const elements = await accentElements();
      expect(elements, palette).toEqual({
        primaryButton: accent.accent,
        selectedChip: accent.accent,
        checkedCheckbox: accent.accent,
        accentText: accent.accent,
      });
      // Nothing else changes: any colour that differs from teal's was teal's
      // accent and is now this palette's.
      const all = await allColours();
      expect(all.length, palette).toBe(teal.all.length);
      const tealAccent = [teal.accent.accent, teal.accent.onAccent, teal.accent.tint];
      const thisAccent = [accent.accent, accent.onAccent, accent.tint];
      const unexpected = all.flatMap((now, index) =>
        now.colours.flatMap((colour, property) => {
          const before = teal.all[index]!.colours[property]!;
          if (colour === before) return [];
          return tealAccent.includes(before) && thisAccent.includes(colour)
            ? []
            : [`${now.element}: ${before} → ${colour}`];
        }),
      );
      expect(unexpected, palette).toEqual([]);

      // The focus ring follows the accent too, on any button.
      await section(page, "Button").locator('button[data-variant="secondary"]').first().focus();
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Tab");
      await expect(page.locator("button:focus-visible")).toHaveCSS("outline-color", accent.accent);
    }

    // The palette switch itself.
    await page.getByRole("button", { name: hebrew ? "ורד" : "Rose", exact: true }).click();
    await expect(page).toHaveURL(/palette=rose/);
    await expect(page.locator("html")).toHaveAttribute("data-palette", "rose");
    // The other switches are kept.
    await expect(page.locator("html")).toHaveAttribute("lang", lang);
    await expect(page.locator("html")).toHaveClass(/\blight\b/);
    await expect(page.locator("html")).not.toHaveAttribute("data-look", /.*/);
  });

  test("007 AC-5.1 AC-5.4 AC-5.6 the calendar at phone and desktop size", async ({
    page,
  }, testInfo) => {
    // WebKit is slow to check accessibility; the other accessibility test needs the same.
    test.setTimeout(90_000);
    const lang = languageOf(testInfo);
    const hebrew = lang === "he";
    await openGallery(page, { lang });
    const week = section(page, "CalendarWeek");
    const calendarParts = [
      'section[aria-labelledby="gallery-CalendarWeek"]',
      'section[aria-labelledby="gallery-CalendarMonth"]',
    ];
    const days = week.getByRole("listitem");
    const month = section(page, "CalendarMonth");
    await expect(days).toHaveCount(7);

    // On a phone the week is a list: each day below the one before, Sunday first.
    const top = async (index: number) => (await days.nth(index).boundingBox())!.y;
    expect(await top(1)).toBeGreaterThan(await top(0));
    await expect(days.nth(0)).toContainText(hebrew ? "יום ראשון" : "Sunday");
    await expect(days.nth(3)).toHaveAttribute("aria-current", "date");
    // Wednesday: the school trip, then the sink, then the dentist and the meeting in time order.
    await expect(days.nth(3).getByRole("link")).toHaveText([
      hebrew ? "טיול שנתי" : "School trip",
      hebrew ? "לתקן את הכיור" : "Fix the sink",
      /16:00–16:30/,
      /19:00–20:00/,
    ]);

    // The month: Sunday first; 3 December has three to-dos, two shown and "+1 more",
    // and tapping the day lists them all.
    const third = month.getByRole("button", {
      name: hebrew ? /^יום חמישי, 3 בדצמבר,/ : /^Thursday, December 3,/,
    });
    await expect(third).toContainText(hebrew ? "עוד 1+" : "+1 more");
    await third.click();
    const list = page.getByRole("dialog");
    await expect(list.getByRole("link")).toHaveCount(3);
    expect(await axeViolations(page, undefined, ['[role="dialog"]'])).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(list).toBeHidden();

    // On a computer the week is seven columns side by side, Sunday at the start,
    // and the vacation is one bar: its pieces on one line, touching.
    await page.setViewportSize({ width: 1440, height: 900 });
    expect(await top(6)).toBe(await top(0));
    const x = async (index: number) => (await days.nth(index).boundingBox())!.x;
    if (hebrew) expect(await x(0)).toBeGreaterThan(await x(6));
    else expect(await x(0)).toBeLessThan(await x(6));
    const vacation = week.getByRole("link", { name: hebrew ? "חופשה במלון" : "Hotel vacation" });
    await expect(vacation).toHaveCount(3);
    const boxes = await Promise.all((await vacation.all()).map((piece) => piece.boundingBox()));
    expect(new Set(boxes.map((box) => box!.y)).size).toBe(1);
    expect(await axeViolations(page, undefined, calendarParts)).toEqual([]);
    // The calendar's controls are still at least 44 × 44.
    for (const control of [
      ...(await week.getByRole("link").all()),
      ...(await month.getByRole("button").all()),
    ]) {
      const box = (await control.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
  });

  test("AC-3.6 accessibility and tap targets", async ({ page }, testInfo) => {
    // It walks every control in the gallery, which grows with each spec. On
    // the iPhone (WebKit) projects in CI it took 1.1–1.5 minutes by spec 007,
    // so 90 seconds was failing at random.
    test.setTimeout(180_000);
    const lang = languageOf(testInfo);
    const hebrew = lang === "he";
    const violations = watchCspViolations(page);
    await openGallery(page, { lang });

    // axe: zero violations on the whole gallery…
    expect(await axeViolations(page)).toEqual([]);
    // …and with the bottom sheet and a dialog open.
    await page.getByRole("button", { name: hebrew ? "הוספה מהירה" : "Quick add" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    expect(await axeViolations(page)).toEqual([]);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: hebrew ? "מחיקת משימה" : "Delete task" }).click();
    await expect(page.getByRole("alertdialog")).toBeVisible();
    expect(await axeViolations(page)).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("alertdialog")).toBeHidden();

    // Every control is at least 44 × 44 and has a name. A radio button is
    // hidden (sr-only) inside its label, which is the tap area; a photo
    // picker's file fields are hidden and opened by its button (spec 002).
    const controls = page.locator(
      "main :is(button, a, select, input:not([type=hidden]):not([type=radio]):not([type=file]), [role=checkbox], label:has(> input[type=radio]))",
    );
    expect(await controls.count()).toBeGreaterThanOrEqual(60);
    for (const control of await controls.all()) {
      const box = (await control.boundingBox())!;
      const label = await control.evaluate((element) => element.outerHTML.slice(0, 80));
      expect(box.width, label).toBeGreaterThanOrEqual(44);
      expect(box.height, label).toBeGreaterThanOrEqual(44);
    }
    // With a mouse, everything that can be pressed shows the hand.
    for (const button of await page
      .locator("main button:not(:disabled):not([aria-busy='true'])")
      .all()) {
      await expect(button).toHaveCSS("cursor", "pointer");
    }

    // Keyboard: Tab reaches every control that can be used, each with a focus
    // ring. Tab stops once in a group of radio buttons (the arrow keys move
    // inside it), so each group counts once.
    const radioGroups = await page.evaluate(
      () =>
        new Set(
          [...document.querySelectorAll("main input[type=radio]:enabled")].map(
            (r) => (r as HTMLInputElement).name,
          ),
        ).size,
    );
    const usable =
      (await page
        .locator(
          "main :is(button:enabled, a[href], select:enabled, textarea:enabled, input:enabled:not([type=hidden]):not([type=radio]):not([type=file]))",
        )
        .count()) + radioGroups;
    const reached = new Set<string>();
    await page.locator("body").focus();
    for (let step = 0; step < usable + 5; step += 1) {
      await page.keyboard.press("Tab");
      const focused = await page.evaluate(() => {
        const element = document.activeElement;
        if (!element || !element.closest("main")) return null;
        const index = [...document.querySelectorAll("main *")].indexOf(element);
        // A text field's ring is drawn on its box (the field's parent), a
        // checkbox's on the box drawn inside its larger tap area, and a radio
        // button's on the swatch next to it.
        const ringed = (node: Element | null) => {
          if (!node) return false;
          const style = getComputedStyle(node);
          return style.outlineStyle !== "none" && style.outlineWidth !== "0px";
        };
        const ring =
          ringed(element) ||
          (element.tagName === "INPUT" && ringed(element.parentElement)) ||
          (element.getAttribute("role") === "checkbox" && ringed(element.firstElementChild)) ||
          ((element as HTMLInputElement).type === "radio" && ringed(element.nextElementSibling));
        return { index, ring };
      });
      if (!focused) continue;
      expect(focused.ring, `focus ring on control ${focused.index}`).toBe(true);
      reached.add(String(focused.index));
    }
    expect(reached.size).toBe(usable);
    expect(violations).toEqual([]);
  });
});
