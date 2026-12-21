import type { TestInfo } from "@playwright/test";

import { addDocumentTo, expect, houseOfTwo, test } from "../fixtures";
import { hydrated, isHebrew, isWide, signInTo } from "../helpers";

// Spec 010, T010 (AC-3.6): Documents on a phone and on a computer, in Hebrew
// and English. On a phone one column: a document's page shows only the
// document. From 1024 px the list sits beside the open document, on the end
// side, tops aligned, as money's screens use the width (spec 006).

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");

test("010 AC-3.6 on a computer the list and the open document sit side by side; on a phone one column", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const hebrew = languageOf(testInfo) === "he";
  const house = await houseOfTwo("Document layout house", newcomer, outsider, languageOf(testInfo));
  const insurance = await addDocumentTo(house.houseId, {
    name: "Car insurance",
    type: "insurance",
    expiresOn: "2031-03-31",
  });
  await addDocumentTo(house.houseId, {
    name: "Fridge warranty",
    type: "warranty",
    expiresOn: "2031-06-30",
  });
  await signInTo(page, newcomer, `/documents/${insurance}`);
  await hydrated(page);
  await expect(page.getByRole("heading", { level: 1, name: "Car insurance" })).toBeVisible();

  const aside = page.getByTestId("columns-aside");
  const listRow = aside.getByRole("link", { name: /Fridge warranty/ });
  if (isWide(page)) {
    await expect(listRow).toBeVisible();
    const main = (await page.getByTestId("columns-main").boundingBox())!;
    const side = (await aside.boundingBox())!;
    expect(Math.abs(main.y - side.y)).toBeLessThan(2);
    if (hebrew) expect(side.x + side.width).toBeLessThanOrEqual(main.x + 1);
    else expect(side.x).toBeGreaterThanOrEqual(main.x + main.width - 1);
    // Choosing another document from the list opens it, with the list still beside it.
    await listRow.click();
    await expect(page.getByRole("heading", { level: 1, name: "Fridge warranty" })).toBeVisible();
    await expect(aside.getByRole("link", { name: /Car insurance/ })).toBeVisible();
  } else {
    await expect(listRow).toBeHidden();
  }
});
