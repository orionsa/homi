import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";

import { axeViolations, COMPONENTS } from "../gallery-checks";
import { hydrated, isHebrew } from "../helpers";

// Spec 012, T002: the basic pieces in the new look, in the component gallery.
// Each test names the design it wants, so it means the same in every project.
// How the pieces behave is in the other gallery tests, which run in both.

const LOOKS = ["ocean", "night"] as const;
const hebrewOf = (testInfo: TestInfo) => isHebrew(testInfo.project.use.locale);

async function openGallery(page: Page, testInfo: TestInfo, look: string, theme = "light") {
  const lang = hebrewOf(testInfo) ? "he" : "en";
  await page.goto(`/dev/ui?lang=${lang}&theme=${theme}&look=${look}`);
  await hydrated(page);
}

const section = (page: Page, component: string) =>
  page.locator(`section[aria-labelledby="gallery-${component}"]`);

/** A colour token's value on this page, as the browser reports it. */
const token = (page: Page, name: string) =>
  page.evaluate((property) => {
    const probe = document.createElement("i");
    probe.style.backgroundColor = `var(${property})`;
    document.body.append(probe);
    const colour = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return colour;
  }, name);

test("012 AC-1.4 a message's colour isn't the look's, and its words say what it means", async ({
  page,
}, testInfo) => {
  const hebrew = hebrewOf(testInfo);
  const kinds = [
    { tone: "success", button: hebrew ? "הצלחה" : "Success" },
    { tone: "warning", button: hebrew ? "אזהרה" : "Warning" },
    { tone: "danger", button: hebrew ? "בעיה" : "Problem" },
  ];
  for (const look of LOOKS) {
    await openGallery(page, testInfo, look);
    const accent = await token(page, "--accent");
    for (const { tone, button } of kinds) {
      await section(page, "Toast").getByRole("button", { name: button, exact: true }).click();
      const message = page.locator(`[data-slot="toast"][data-tone="${tone}"]`);
      await expect(message).toBeVisible();
      const colour = await token(page, `--${tone}`);
      expect(colour, `${look} ${tone}`).not.toBe(accent);
      await expect(message.locator("svg").first()).toHaveCSS("color", colour);
      // The words are there in the ordinary text colour, never the colour alone.
      expect((await message.innerText()).trim().length).toBeGreaterThan(3);
      await expect(message).toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)");
    }
  }
});

test("012 AC-1.5 member and category colours are the stored ones in both looks, and initials are readable", async ({
  page,
}, testInfo) => {
  /** Each member or category colour drawn in the gallery, by its class. */
  const drawn = () =>
    page.evaluate(() => {
      const colours: Record<string, string> = {};
      for (const element of document.querySelectorAll(
        "main [class*='bg-member-'], main [class*='bg-category-']",
      )) {
        const name = /\bbg-(?:member|category)-\d+\b/.exec(
          element.getAttribute("class") ?? "",
        )?.[0];
        if (name) colours[name] = getComputedStyle(element).backgroundColor;
      }
      return colours;
    });
  await openGallery(page, testInfo, "current");
  const stored = await drawn();
  expect(Object.keys(stored).length).toBeGreaterThanOrEqual(12);
  for (const look of LOOKS) {
    for (const theme of ["light", "dark"]) {
      await openGallery(page, testInfo, look, theme);
      expect(await drawn(), `${look} ${theme}`).toEqual(stored);
      expect(
        await axeViolations(page, ["color-contrast"], ['[aria-labelledby="gallery-Avatar"]']),
      ).toEqual([]);
    }
  }
});

test("012 AC-4.1 the main button is the only solid one, and deleting is red", async ({
  page,
}, testInfo) => {
  for (const look of LOOKS) {
    await openGallery(page, testInfo, look);
    const button = (variant: string) =>
      section(page, "Button").locator(`button[data-variant="${variant}"]:enabled`).first();
    await expect(button("default")).toHaveCSS("background-color", await token(page, "--accent"));
    await expect(button("secondary")).toHaveCSS("background-color", await token(page, "--muted"));
    await expect(button("ghost")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(button("destructive")).toHaveCSS(
      "background-color",
      await token(page, "--danger"),
    );
    // Without outlines, and fully rounded.
    for (const variant of ["default", "secondary", "ghost", "destructive"]) {
      await expect(button(variant)).toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)");
      const box = (await button(variant).boundingBox())!;
      const corner = await button(variant).evaluate((element) =>
        parseFloat(getComputedStyle(element).borderStartStartRadius),
      );
      expect(corner, variant).toBeGreaterThanOrEqual(box.height / 2);
    }
  }
});

test("012 AC-4.2 rows are separated by space, with every fact they had", async ({
  page,
}, testInfo) => {
  const rows = COMPONENTS.filter((name) => /Row(List)?$/.test(name));
  expect(rows).toContain("TaskRow");
  const facts = async () => {
    const texts: Record<string, string> = {};
    for (const row of rows)
      texts[row] = (await section(page, row).innerText()).replace(/\s+/g, " ");
    return texts;
  };
  /** The space and the lines between the rows of the list that has lines today. */
  const between = () =>
    page
      .getByTestId("row-list-lines")
      .getByRole("listitem")
      .evaluateAll((items) => ({
        gap: Math.round(
          items[1]!.getBoundingClientRect().top - items[0]!.getBoundingClientRect().bottom,
        ),
        thickestLine: Math.max(
          ...items.map((item) => {
            const style = getComputedStyle(item);
            return parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth);
          }),
        ),
      }));

  await openGallery(page, testInfo, "current");
  const before = await facts();
  expect(await between()).toEqual({ gap: 0, thickestLine: 1 });
  for (const look of LOOKS) {
    await openGallery(page, testInfo, look);
    expect(await between(), look).toEqual({ gap: 12, thickestLine: 0 });
    expect(await facts(), look).toEqual(before);
    // Cards have no outline, and 28 px corners.
    const card = section(page, "Card").locator('[data-slot="card"]').first();
    await expect(card).toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)");
    await expect(card).toHaveCSS("border-top-left-radius", "28px");
  }
});

test("012 AC-4.3 everything pressable is 44 × 44 and shows focus, pressed, chosen, busy and unavailable", async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  for (const look of LOOKS) {
    await openGallery(page, testInfo, look);
    // Measured in one go: hundreds of controls, one by one, is slow in WebKit.
    const small = await page
      .locator(
        "main :is(button, a, select, input:not([type=hidden]):not([type=radio]):not([type=file]), [role=checkbox], label:has(> input[type=radio])):not([aria-hidden=true])",
      )
      .evaluateAll((controls) =>
        controls
          .map((control) => ({ box: control.getBoundingClientRect(), html: control.outerHTML }))
          .filter(({ box }) => box.width > 0 && (box.width < 43.9 || box.height < 43.9))
          .map(({ box, html }) => `${box.width} × ${box.height}: ${html.slice(0, 80)}`),
      );
    expect(small, look).toEqual([]);

    const accent = await token(page, "--accent");
    const buttons = section(page, "Button");
    // Focus: the ring, in the look's accent. Focused from code, before the mouse is
    // used: Safari's Tab key skips some controls.
    await buttons.locator('button[data-variant="secondary"]').first().focus();
    const focused = page.locator("button:focus-visible");
    await expect(focused).toHaveCSS("outline-color", accent);
    await expect(focused).toHaveCSS("outline-width", "2px");
    // The remove button inside a member's chip: its ring is in the chip's text colour.
    const remove = section(page, "Chip")
      .locator("button.text-member-foreground, .text-member-foreground button")
      .first();
    await remove.focus();
    await expect(remove).toHaveCSS("outline-color", "rgb(255, 255, 255)");
    // Pressed, while the finger or the mouse is down: a button fades, a row fills.
    const press = async (control: Locator, property: string, value: string) => {
      await control.scrollIntoViewIfNeeded();
      const { x, y, width, height } = (await control.boundingBox())!;
      await page.mouse.move(x + width / 2, y + height / 2);
      await expect(control).not.toHaveCSS(property, value);
      await page.mouse.down();
      await expect(control).toHaveCSS(property, value);
      // Letting go chooses nothing: the click is stopped.
      await page.evaluate(() =>
        document.addEventListener(
          "click",
          (event) => {
            event.preventDefault();
            event.stopPropagation();
          },
          { capture: true, once: true },
        ),
      );
      await page.mouse.up();
    };
    await press(buttons.locator('button[data-variant="secondary"]').first(), "opacity", "0.8");
    const row = section(page, "TaskRow").getByRole("link").first();
    await press(row, "background-color", await token(page, "--muted"));
    // Busy has a spinner; unavailable is faded, without one.
    const busy = buttons.locator('button[aria-busy="true"]').first();
    await expect(busy.locator("svg")).toHaveCount(1);
    const unavailable = buttons.locator('button:disabled:not([aria-busy="true"])').first();
    await expect(unavailable).toHaveCSS("opacity", "0.5");
    await expect(unavailable.locator("svg")).toHaveCount(0);
    // Chosen is solid, the others aren't.
    const choices = section(page, "SegmentedControl").locator("label").locator("input + span");
    const fills = await choices.evaluateAll((all) =>
      all.map((choice) => ({
        chosen: (choice.previousElementSibling as HTMLInputElement).checked,
        fill: getComputedStyle(choice).backgroundColor,
      })),
    );
    expect(fills.some((choice) => choice.chosen)).toBe(true);
    for (const { chosen, fill } of fills) expect(fill === accent).toBe(chosen);
  }
});

test("012 FR-015 at 320 px no component sticks out sideways", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 320, height: 700 });
  for (const look of LOOKS) {
    await openGallery(page, testInfo, look);
    const wide = await page.evaluate(() => {
      const sections = [...document.querySelectorAll<HTMLElement>("main > section")];
      return sections
        .filter((one) => one.scrollWidth > one.clientWidth + 1)
        .map((one) => one.getAttribute("aria-labelledby"));
    });
    expect(wide, look).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), look).toBe(320);
  }
});

test("012 AC-4.4 every component is in the gallery in both looks", async ({ page }, testInfo) => {
  // axe reads the whole gallery four times; WebKit is slow at it (gallery.spec.ts, AC-3.6).
  test.setTimeout(240_000);
  for (const look of LOOKS) {
    for (const theme of ["light", "dark"]) {
      await openGallery(page, testInfo, look, theme);
      for (const component of COMPONENTS) {
        await expect(section(page, component), component).toBeVisible();
      }
      expect(await axeViolations(page), `${look} ${theme}`).toEqual([]);
    }
  }
});
