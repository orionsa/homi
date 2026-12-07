import { expect, test, type Page, type TestInfo } from "@playwright/test";

import { watchCspViolations } from "./helpers";

// Spec 002, T007 and T008: using the new pickers in the gallery (/dev/ui),
// on both phone profiles and in both languages. Their look, accessibility,
// tap sizes and focus rings are checked with the rest of the gallery in
// gallery.spec.ts.

const hebrewOf = (testInfo: TestInfo) => testInfo.project.use.locale !== "en-US";
/**
 * Opens the gallery in the project's language (signed out, pages are Hebrew
 * unless the switch says otherwise), and waits until its scripts run: the
 * sample photos appear only then (as in gallery.spec.ts), so no tap or typing
 * happens before the pickers can react to it.
 */
const openGallery = async (page: Page, testInfo: TestInfo) => {
  await page.goto(`/dev/ui?lang=${hebrewOf(testInfo) ? "he" : "en"}`);
  await expect(page.locator("main img")).toHaveCount(4);
};
const section = (page: Page, component: string) =>
  page.locator(`section[aria-labelledby="gallery-${component}"]`);
/** The tap area (label) around a radio button, as a finger presses it. */
const tapAreaOf = (page: Page, area: ReturnType<Page["locator"]>, name: string) =>
  area.locator("label", { has: page.getByRole("radio", { name, exact: true }) });

/**
 * A photo-like picture made in the browser, as PNG: a colour gradient with
 * a little grain, like a camera's, so the PNG is well over 300 KB.
 */
async function bigPicture(page: Page, width: number, height: number): Promise<Buffer> {
  const base64 = await page.evaluate(
    ([w, h]) => {
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const context = canvas.getContext("2d")!;
      const pixels = context.createImageData(w, h);
      for (let i = 0; i < pixels.data.length; i += 1) {
        const pixel = i / 4;
        const x = pixel % w;
        const y = Math.floor(pixel / w);
        const channel = i % 4;
        const base = channel === 0 ? (x / w) * 255 : channel === 1 ? (y / h) * 255 : 128;
        pixels.data[i] = channel === 3 ? 255 : base + Math.random() * 16 - 8;
      }
      context.putImageData(pixels, 0, 0);
      return canvas.toDataURL("image/png").split(",")[1]!;
    },
    [width, height] as const,
  );
  return Buffer.from(base64, "base64");
}

/**
 * The shrunk picture a photo picker hands its form (the file in its form
 * field), and the longest side of the preview it shows. The page's strict
 * security policy doesn't let it fetch its own blob: pictures, so the file
 * is read from the form field.
 */
const pickedPicture = async (picker: ReturnType<Page["locator"]>) => ({
  ...(await picker.locator("input[type=file][name]").evaluate((element) => {
    const file = (element as HTMLInputElement).files?.[0];
    return { bytes: file?.size ?? 0, type: file?.type ?? "" };
  })),
  longest: await picker.locator("img").evaluate(async (element) => {
    const image = element as HTMLImageElement;
    await image.decode();
    return Math.max(image.naturalWidth, image.naturalHeight);
  }),
});

/** The photo pickers in the gallery: two member photos (without and with one), then the cover. */
const photoPickers = (page: Page, hebrew: boolean) => ({
  member: section(page, "PhotoPicker")
    .getByRole("group", { name: hebrew ? "התמונה שלך" : "Your photo" })
    .first(),
  cover: section(page, "PhotoPicker").getByRole("group", {
    name: hebrew ? "תמונת שער" : "Cover photo",
  }),
});

test("002 AC-4.4 the photo picker shrinks a big picture on the phone, under 300 KB", async ({
  page,
}, testInfo) => {
  const hebrew = hebrewOf(testInfo);
  const violations = watchCspViolations(page);
  await openGallery(page, testInfo);
  const { member, cover } = photoPickers(page, hebrew);
  const picture = {
    name: "big.png",
    mimeType: "image/png",
    buffer: await bigPicture(page, 2400, 1800),
  };
  expect(picture.buffer.length).toBeGreaterThan(300 * 1024);

  // A member's photo: at most 512 px.
  await member.locator('input[type="file"][accept="image/*"]').setInputFiles(picture);
  await expect(member.locator("img")).toHaveAttribute("src", /^blob:/);
  const memberPhoto = await pickedPicture(member);
  expect(memberPhoto.longest).toBeLessThanOrEqual(512);
  expect(memberPhoto.bytes).toBeGreaterThan(0);
  expect(memberPhoto.bytes).toBeLessThanOrEqual(300 * 1024);
  expect(["image/webp", "image/jpeg"]).toContain(memberPhoto.type);
  await expect(
    member.getByRole("button", { name: hebrew ? "הסרה" : "Remove", exact: true }),
  ).toBeVisible();

  // The cover: at most 1600 px.
  await cover.locator('input[type="file"][accept="image/*"]').setInputFiles(picture);
  await expect(cover.locator("img")).toHaveAttribute("src", /^blob:/);
  const coverPhoto = await pickedPicture(cover);
  expect(coverPhoto.longest).toBeLessThanOrEqual(1600);
  expect(coverPhoto.bytes).toBeGreaterThan(0);
  expect(coverPhoto.bytes).toBeLessThanOrEqual(300 * 1024);

  // Removing it brings back the empty cover.
  await cover.getByRole("button", { name: hebrew ? "הסרה" : "Remove", exact: true }).click();
  await expect(cover.locator("img")).toHaveCount(0);
  expect(violations).toEqual([]);
});

test("the photo picker says so when a file isn't a picture", async ({ page }, testInfo) => {
  const hebrew = hebrewOf(testInfo);
  await openGallery(page, testInfo);
  const { cover } = photoPickers(page, hebrew);
  await cover.locator('input[type="file"][accept="image/*"]').setInputFiles({
    name: "notes.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("not a picture"),
  });
  await expect(cover.getByRole("alert")).toHaveText(
    hebrew
      ? "אי אפשר לפתוח את התמונה הזו. נסו תמונה אחרת."
      : "That picture can't be opened. Try another one.",
  );
});

test("the colour and palette pickers work with the arrow keys", async ({ page }, testInfo) => {
  const hebrew = hebrewOf(testInfo);
  await openGallery(page, testInfo);
  const colours = section(page, "ColorPicker");
  await colours.getByRole("radio", { name: hebrew ? "צבע 6" : "Colour 6" }).focus();
  // Down is "next" in every browser and both directions (left and right
  // differ between Safari and Chrome in right-to-left).
  await page.keyboard.press("ArrowDown");
  await expect(colours.getByRole("radio", { name: hebrew ? "צבע 7" : "Colour 7" })).toBeChecked();

  const palettes = section(page, "PalettePicker");
  await palettes.getByText(hebrew ? "ורד" : "Rose", { exact: true }).click();
  await expect(palettes.getByRole("radio", { name: hebrew ? "ורד" : "Rose" })).toBeChecked();
});

test("the emoji picker takes one typed emoji, and says so otherwise", async ({
  page,
}, testInfo) => {
  const hebrew = hebrewOf(testInfo);
  await openGallery(page, testInfo);
  const emoji = section(page, "EmojiPicker");
  const field = emoji.getByLabel(hebrew ? "או הקלידו אימוג׳י אחר" : "Or type any emoji");

  await field.fill("ab");
  await expect(emoji.getByText(hebrew ? "הקלידו אימוג׳י אחד" : "Type one emoji")).toBeVisible();
  await field.fill("🇮🇱");
  await expect(emoji.getByText(hebrew ? "הקלידו אימוג׳י אחד" : "Type one emoji")).toHaveCount(0);
  // A typed emoji replaces the suggestion that was chosen.
  await expect(emoji.getByRole("radio", { checked: true })).toHaveCount(0);

  await tapAreaOf(page, emoji, "🌳").click();
  await expect(emoji.getByRole("radio", { name: "🌳" })).toBeChecked();
  await expect(field).toHaveValue("");
  await tapAreaOf(page, emoji, hebrew ? "בלי אימוג׳י" : "No emoji").click();
  await expect(
    emoji.getByRole("radio", { name: hebrew ? "בלי אימוג׳י" : "No emoji" }),
  ).toBeChecked();
});
