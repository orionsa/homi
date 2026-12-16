import type { TestInfo } from "@playwright/test";

import en from "../../messages/en.json" with { type: "json" };
import he from "../../messages/he.json" with { type: "json" };
import {
  addCommentTo,
  addSeriesTo,
  addTaskTo,
  expect,
  houseOfTwo,
  rotationOf,
  test,
} from "./fixtures";
import { hydrated, isHebrew, signInTo } from "./helpers";

// Spec 007, T021 (AC-10.3; research R10): an admin removes an adult in the
// app. Their waiting and accepted tasks go back to the open pool, they leave
// every rotation, and their comments stay, marked "former member". The
// module's part is tested in tests/integration/tasks-removal.test.ts.

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");
const REMOVE = {
  he: { remove: "הסרה מהבית", confirm: "הסרה" },
  en: { remove: "Remove from the house", confirm: "Remove" },
};

test("007 AC-10.3 removing an adult returns their tasks to the open pool and shows former member", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  test.setTimeout(90_000);
  const language = languageOf(testInfo);
  const text = (language === "he" ? he : en).tasks;
  const house = await houseOfTwo("Removal house", newcomer, outsider, language);
  const accepted = await addTaskTo(house.houseId, {
    title: "Mow the lawn",
    status: "accepted",
    assigneeId: house.adultId,
  });
  const waiting = await addTaskTo(house.houseId, {
    title: "Paint the fence",
    status: "waiting",
    assigneeId: house.adultId,
    assignedBy: house.adminId,
  });
  await addCommentTo(house.houseId, accepted, house.adultId, "I'll do it on Friday");
  const series = await addSeriesTo(house.houseId, {
    title: "Take out the trash",
    startsOn: "2030-01-06",
    rotation: [house.adminId, house.adultId],
  });

  // The admin removes the adult.
  await signInTo(page, newcomer, `/members/${house.adultId}`);
  await hydrated(page);
  await page.getByRole("button", { name: REMOVE[language].remove }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: REMOVE[language].confirm })
    .click();
  await page.waitForURL((url) => url.pathname === "/members");

  // Both tasks are in the open pool.
  await page.goto("/tasks?view=open");
  await hydrated(page);
  const main = page.getByRole("main");
  await expect(main.getByText("Mow the lawn")).toBeVisible();
  await expect(main.getByText("Paint the fence")).toBeVisible();

  // The comment keeps its author, marked as a former member.
  await page.goto(`/tasks/${accepted}`);
  await expect(page.getByRole("main")).toContainText(
    text.page.formerMember.replace("{name}", house.adultName),
  );
  await page.goto(`/tasks/${waiting}`);
  await expect(page.getByRole("main")).toContainText(text.row.open);

  // Out of the rotation.
  expect(await rotationOf(series)).toEqual([house.adminId]);
});
