import type { Page, TestInfo } from "@playwright/test";

import { addEventTo, addTaskTo, expect, houseOfTwo, storedPhotoBytes, test } from "./fixtures";
import { bigPicture, hydrated, isHebrew, signInTo } from "./helpers";

// Spec 007, T016: photos on a task and an event — adding one shows its
// thumbnail and opens it full size; removing one offers "Undo" — on both
// phone profiles, in Hebrew and English. Who may read a stored photo is
// tested against real Storage in tests/integration/tasks-photos.test.ts.

const TEXT = {
  he: {
    photos: "תמונות",
    add: "הוספת תמונה",
    photo: (n: number, of: number) => `תמונה ${n} מתוך ${of}`,
    remove: (n: number) => `הסרת תמונה ${n}`,
    close: "סגירה",
    removed: "התמונה הוסרה",
    undo: "ביטול",
    restored: "התמונה חזרה",
  },
  en: {
    photos: "Photos",
    add: "Add photo",
    photo: (n: number, of: number) => `Photo ${n} of ${of}`,
    remove: (n: number) => `Remove photo ${n}`,
    close: "Close",
    removed: "Photo removed",
    undo: "Undo",
    restored: "Photo back",
  },
};

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");
const photosOf = (page: Page, text: (typeof TEXT)["en"]) =>
  page.getByRole("region", { name: text.photos });

/** Chooses a big camera-like picture and waits for its thumbnail. */
async function addPicture(page: Page, text: (typeof TEXT)["en"], count: number): Promise<void> {
  const picture = {
    name: "camera.png",
    mimeType: "image/png",
    buffer: await bigPicture(page, 2400, 1800),
  };
  expect(picture.buffer.length).toBeGreaterThan(300 * 1024);
  await photosOf(page, text).getByTestId("photo-file").setInputFiles(picture);
  await expect(
    photosOf(page, text).getByRole("button", { name: text.photo(count, count) }),
  ).toBeVisible({ timeout: 15_000 });
}

test("007 AC-7.3 adding a photo shows its thumbnail and opens it full size", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  test.setTimeout(90_000);
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("Photo house", newcomer, outsider, languageOf(testInfo));
  const task = await addTaskTo(house.houseId, { title: "Fix the sink" });
  const event = await addEventTo(house.houseId, { title: "Holiday meal", startOn: "2027-01-01" });

  await signInTo(page, newcomer, `/tasks/${task}`);
  await hydrated(page);
  await addPicture(page, text, 1);
  await addPicture(page, text, 2);

  // Stored small, from Homi's own address.
  const thumbnail = photosOf(page, text).locator("img").first();
  const address = (await thumbnail.getAttribute("src"))!;
  expect(address).toMatch(new RegExp(`^/photos/${house.houseId}/tasks/${task}/`));
  const bytes = await storedPhotoBytes(address);
  expect(bytes).not.toBeNull();
  expect(bytes!).toBeLessThanOrEqual(300 * 1024);

  // Full size in a sheet.
  await photosOf(page, text)
    .getByRole("button", { name: text.photo(1, 2) })
    .click();
  const sheet = page.getByRole("dialog", { name: text.photo(1, 2) });
  await expect(sheet.locator("img")).toHaveAttribute("src", address);
  await sheet.getByRole("button", { name: text.close }).click();

  await page.goto(`/events/${event}`);
  await hydrated(page);
  await addPicture(page, text, 1);
  expect(await photosOf(page, text).locator("img").first().getAttribute("src")).toMatch(
    new RegExp(`^/photos/${house.houseId}/events/${event}/`),
  );
});

test("007 AC-7.4 remove and undo", async ({ page, newcomer, outsider }, testInfo) => {
  test.setTimeout(90_000);
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("Undo photo house", newcomer, outsider, languageOf(testInfo));
  const task = await addTaskTo(house.houseId, { title: "Broken tap" });

  await signInTo(page, newcomer, `/tasks/${task}`);
  await hydrated(page);
  await addPicture(page, text, 1);

  await photosOf(page, text)
    .getByRole("button", { name: text.remove(1) })
    .click();
  await expect(page.getByText(text.removed, { exact: true })).toBeVisible();
  await expect(photosOf(page, text).locator("img")).toHaveCount(0);

  await page.getByRole("button", { name: text.undo, exact: true }).click();
  await expect(page.getByText(text.restored, { exact: true })).toBeVisible();
  await expect(photosOf(page, text).locator("img")).toHaveCount(1);
});
