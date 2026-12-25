import type { Page, TestInfo } from "@playwright/test";

import { addDocumentTo, addEventTo, addTaskTo, expect, houseOfTwo, test } from "../fixtures";
import { designOf, hydrated, isHebrew, signInTo } from "../helpers";
import { dayIn } from "../house-clock";
import { addNotificationTo } from "../notifications-browser";

// Spec 012, T009: Events, Documents and Notifications in the new look, with
// the first two's summary cards. What the lists show is specs 007's, 008's
// and 010's tests (events, documents and notifications-*.spec.ts), which run
// in both designs.

const TEXT = {
  he: { days: "ימים", today: "היום", renewSoon: "לחדש בקרוב", unread: "לא נקראה" },
  en: { days: "days", today: "Today", renewSoon: "Renew soon", unread: "Unread" },
};

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");
const inLook = (testInfo: TestInfo) => designOf(testInfo) === "look";
const card = (page: Page) => page.getByTestId("summary-card");
const value = (page: Page) => page.getByTestId("summary-value");
const shown = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;

test("012 AC-3.1 Events and Documents open with their card", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const home = await houseOfTwo("Cards house", newcomer, outsider, languageOf(testInfo));
  // Started already (all day today), so it isn't the next one.
  await addEventTo(home.houseId, { title: "Cleaning day", startOn: dayIn(0) });
  await addEventTo(home.houseId, {
    title: "Trip to the north",
    startOn: dayIn(3),
    endOn: dayIn(5),
    location: "Galilee",
    participants: [home.adminId, home.adultId],
    guests: ["Grandma"],
  });
  await addEventTo(home.houseId, { title: "Theatre", startOn: dayIn(15) });
  const passport = { type: "passport", memberId: home.adultId } as const;
  await addDocumentTo(home.houseId, { name: "Passport", expiresOn: dayIn(12), ...passport });
  await addDocumentTo(home.houseId, {
    name: "Car insurance",
    type: "insurance",
    carLabel: "Mazda",
    expiresOn: dayIn(0),
  });
  await addDocumentTo(home.houseId, {
    name: "Licence",
    type: "licence",
    expiresOn: dayIn(300),
  });
  await signInTo(page, outsider, "/events");
  await hydrated(page);
  if (!inLook(testInfo)) {
    await expect(page.getByText("Trip to the north")).toBeVisible();
    await expect(card(page)).toHaveCount(0);
    await page.goto("/documents");
    await expect(page.getByText("Car insurance")).toBeVisible();
    await expect(card(page)).toHaveCount(0);
    return;
  }
  // The next event that hasn't started: its day, its days, its place and who's in it.
  await expect(page.getByTestId("summary-title")).toHaveText("Trip to the north");
  await expect(value(page)).toContainText(new RegExp(`^${Number(dayIn(3).slice(8, 10))}\\D`));
  for (const fact of [`${shown(dayIn(3))} – ${shown(dayIn(5))}`, "Galilee", /Grandma/]) {
    await expect(card(page)).toContainText(fact);
  }
  await page.goto("/events?past=1");
  await hydrated(page);
  await expect(card(page)).toHaveCount(0);

  // The soonest in "Renew soon": it expires today, so no bar is left.
  await page.goto("/documents");
  await hydrated(page);
  await expect(card(page)).toContainText(text.renewSoon);
  await expect(page.getByTestId("summary-title")).toHaveText("Car insurance");
  await expect(value(page)).toHaveText(text.today);
  await expect(card(page)).toContainText("Mazda");
  await expect(card(page).locator('[data-bar="filled"]')).toHaveCount(0);
  // Filtered by a member, the card follows.
  await page.goto(`/documents?member=${home.adultId}`);
  await hydrated(page);
  await expect(page.getByTestId("summary-title")).toHaveText("Passport");
  await expect(value(page)).toHaveText(`12 ${text.days}`);
  await expect(card(page)).toContainText(shown(dayIn(12)));
  await expect(card(page).locator('[data-bar="filled"]')).toHaveCount(8);
  // Filtered to one that isn't in "Renew soon", there's none (AC-3.6).
  await page.goto("/documents?type=licence");
  await hydrated(page);
  await expect(page.getByText("Licence", { exact: true }).first()).toBeVisible();
  await expect(card(page)).toHaveCount(0);
});

test("012 AC-3.8 tapping the card opens the event, and the document", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  test.skip(!inLook(testInfo), "Today's design has no summary card.");
  const home = await houseOfTwo("Tap house", newcomer, outsider, languageOf(testInfo));
  const eventId = await addEventTo(home.houseId, { title: "Theatre", startOn: dayIn(2) });
  const documentId = await addDocumentTo(home.houseId, {
    name: "Passport",
    type: "passport",
    expiresOn: dayIn(12),
  });
  await signInTo(page, outsider, "/events");
  await hydrated(page);
  await card(page).click();
  await expect(page).toHaveURL(new RegExp(`/events/${eventId}$`));
  await page.goto("/documents");
  await hydrated(page);
  await card(page).click();
  await expect(page).toHaveURL(new RegExp(`/documents/${documentId}$`));
  await expect(page.getByRole("heading", { level: 1, name: "Passport" })).toBeVisible();
  await expect(card(page)).toHaveCount(0);
  // On a computer the list is beside the open document, still without the card.
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(page.locator('li[aria-current="page"]')).toBeVisible();
  await expect(card(page)).toHaveCount(0);
});

test("012 AC-1.1 each notification is a card, and an unread one says so in words", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const home = await houseOfTwo("Bell house", newcomer, outsider, languageOf(testInfo));
  const title = "Water the plants";
  const taskId = await addTaskTo(home.houseId, {
    title,
    status: "waiting",
    assigneeId: home.adultId,
    assignedBy: home.adminId,
  });
  await addNotificationTo(home.houseId, home.adultId, {
    type: "task_asked",
    params: { title },
    link: `/tasks/${taskId}`,
    subject: { type: "task", id: taskId },
  });
  await signInTo(page, outsider, "/notifications");
  await hydrated(page);
  const row = page.getByTestId("notification-row");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText(`${text.unread}:`);
  const item = page.getByRole("listitem").filter({ has: row });
  await expect(item).toHaveCSS("border-top-left-radius", inLook(testInfo) ? "28px" : "0px");
});
