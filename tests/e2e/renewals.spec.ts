import { randomUUID } from "node:crypto";

import type { Page, TestInfo } from "@playwright/test";

import { addTaskTo, expect, houseOfTwo, test } from "./fixtures";
import { hydrated, isHebrew, signInTo } from "./helpers";

// Spec 010, T003: a renewal task's words before its title, in the list, on
// Today, in the calendar and on its page, in the person's language, and the
// task page's link to its document. Documents have no screens yet, so the
// renewal tasks are written straight in the database.

const TEXT = {
  he: {
    renew: "חידוש:",
    carTest: "טסט:",
    document: "מסמך",
    all: "כל המשימות",
  },
  en: {
    renew: "Renew:",
    carTest: "Car test:",
    document: "Document",
    all: "All tasks",
  },
};

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");
const main = (page: Page) => page.getByRole("main");

/** Today in Israel, as YYYY-MM-DD. */
const today = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date());

/** The words, then the name (kept in its own direction, so anything may sit between). */
const titled = (words: string, name: string) =>
  new RegExp(`${words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\W*${name}`);

test("010 AC-4.5 a renewal task shows its kind's words in the list, on Today and in the calendar, in each person's language, and links to its document", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const language = languageOf(testInfo);
  const text = TEXT[language];
  const house = await houseOfTwo("Renewals house", newcomer, outsider, language);
  const insuranceDocument = randomUUID();
  const insurance = await addTaskTo(house.houseId, {
    title: "Car insurance",
    dueOn: today(),
    renewal: { documentId: insuranceDocument, kind: "renew" },
  });
  await addTaskTo(house.houseId, {
    title: "Mazda 3",
    dueOn: "2030-01-10",
    renewal: { documentId: randomUUID(), kind: "car_test" },
  });
  await addTaskTo(house.houseId, { title: "Fix the sink", dueOn: "2030-01-10" });

  // The list: the words before a renewal's name; an ordinary task as typed.
  await signInTo(page, newcomer, "/tasks?view=all", "/tasks");
  await hydrated(page);
  const list = main(page).getByRole("list", { name: text.all });
  await expect(list.getByRole("link", { name: titled(text.renew, "Car insurance") })).toBeVisible();
  await expect(list.getByRole("link", { name: titled(text.carTest, "Mazda 3") })).toBeVisible();
  const sink = list.getByRole("link", { name: /Fix the sink/ });
  await expect(sink).toBeVisible();
  await expect(sink).not.toContainText(text.renew);

  // Today: due today, so it's in Today's sections.
  await page.goto("/");
  await hydrated(page);
  await expect(
    main(page)
      .getByRole("link", { name: titled(text.renew, "Car insurance") })
      .first(),
  ).toBeVisible();

  // The calendar, on its due date.
  await page.goto("/tasks/calendar?date=2030-01-10");
  await hydrated(page);
  await expect(
    main(page)
      .getByRole("link", { name: titled(text.carTest, "Mazda 3") })
      .first(),
  ).toBeVisible();
  await expect(
    main(page)
      .getByRole("link", { name: /Fix the sink/ })
      .first(),
  ).not.toContainText(text.carTest);

  // Its page: the words in the title, and a link to its document.
  // No waiting for a quiet network here: the browser fetches the document's
  // page ahead, and that page comes with T008 (until then it's "not found").
  await page.goto(`/tasks/${insurance}`);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(text.renew);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Car insurance");
  await expect(main(page).getByText(text.document, { exact: true })).toBeVisible();
  await expect(main(page).getByRole("link", { name: "Car insurance" })).toHaveAttribute(
    "href",
    `/documents/${insuranceDocument}`,
  );
});

// T016: "Renewal coming up" reaches the other adult (AC-9.1).
test("010 AC-9.1 the other adult sees Renewal coming up in their list, and tapping it opens the task", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const he = languageOf(testInfo) === "he";
  await houseOfTwo("Renewal notice house", newcomer, outsider, languageOf(testInfo));
  // The newcomer adds a document inside its renewal window: its task comes at once.
  await signInTo(page, newcomer, "/documents/new");
  await hydrated(page);
  await page.getByLabel(he ? "שם" : "Name", { exact: true }).fill("Car insurance");
  const expiresOn = new Date(Date.now() + 20 * 86_400_000).toISOString().slice(0, 10);
  await page.getByLabel(he ? "תאריך תפוגה" : "Expiry date").fill(expiresOn);
  await page.getByRole("button", { name: he ? "שמירה" : "Save", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Car insurance" })).toBeVisible();
  await page.context().clearCookies();

  // The other adult has it in their list; the one who saved doesn't.
  await signInTo(page, outsider, "/notifications");
  await hydrated(page);
  const row = page.getByTestId("notification-row").filter({ hasText: "Car insurance" });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText(he ? "חידוש מתקרב" : "Renewal coming up");
  await expect(row).toContainText(
    he ? /חידוש: .*Car insurance.*, בתוקף עד/ : /Renew: .*Car insurance.*, expires/,
  );
  await row.click();
  await page.waitForURL(/\/tasks\/[0-9a-f-]{36}/);
  await expect(main(page)).toContainText("Car insurance");
});
