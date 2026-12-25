import type { Page, TestInfo } from "@playwright/test";

import {
  addBillTo,
  addBudgetTo,
  addDefaultCategories,
  addDocumentTo,
  addEventTo,
  addExpenseTo,
  addShoppingTo,
  addTaskTo,
  decorateHouse,
  expect,
  houseOfTwo,
  linkRenewalTask,
  test,
  type E2eHouse,
} from "../fixtures";
import { designOf, hydrated, isHebrew, signInTo } from "../helpers";
import { dayIn, todayAt } from "../house-clock";
import { thisMonth } from "../money-dates";

// Spec 012, T005: Today in the new look, with its summary card. Each test makes
// its own house of two and opens Today as the adult, with the browser's clock
// set to a time today, so nothing depends on when the tests run. What Today's
// sections show is spec 008's tests (tests/e2e/shell/today.spec.ts), which run
// in both designs.

const TEXT = {
  he: { nextIn: "הבא בעוד", nextAt: "הבא בשעה", rest: "עוד להיום" },
  en: { nextIn: "Next in", nextAt: "Next at", rest: "More for today" },
};

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");
const inLook = (testInfo: TestInfo) => designOf(testInfo) === "look";
const card = (page: Page) => page.getByTestId("summary-card");
const value = (page: Page) => page.getByTestId("summary-value");
const rows = (page: Page) => page.getByTestId("today-items").getByRole("listitem");

/**
 * No live updates in this page: their connection runs on the page's clock too,
 * so jumping ahead would look like a lost one, and coming back reads Today again.
 */
const withoutLiveUpdates = (page: Page) => page.routeWebSocket(/\/realtime\//, () => {});

/** A dentist at 08:30, a parents' meeting at 16:30 with a guest, and a to-do. */
async function dayOf(home: E2eHouse) {
  const dentist = await addTaskTo(home.houseId, {
    title: "Dentist",
    startsAt: todayAt("08:30"),
    endsAt: todayAt("09:15"),
    status: "accepted",
    assigneeId: home.adultId,
  });
  await addTaskTo(home.houseId, { title: "Vet", startsAt: todayAt("08:30") });
  const meeting = await addEventTo(home.houseId, {
    title: "Parents meeting",
    startsAt: todayAt("16:30"),
    endsAt: todayAt("17:30"),
    participants: [home.adminId],
    guests: ["Grandma"],
  });
  await addTaskTo(home.houseId, { title: "Water the plants", dueOn: dayIn(0) });
  return { dentist, meeting };
}

test("012 AC-3.1 Today opens with the next thing, and 012 AC-3.2 it's the first timed thing in the list below that hasn't started", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const home = await houseOfTwo("Next house", newcomer, outsider, languageOf(testInfo));
  await dayOf(home);
  await page.clock.install({ time: new Date(todayAt("07:50")) });
  await signInTo(page, outsider, "/");
  await hydrated(page);
  await expect(rows(page)).toHaveCount(4);
  if (!inLook(testInfo)) {
    await expect(card(page)).toHaveCount(0);
    return;
  }
  await expect(value(page)).toContainText("40");
  await expect(card(page)).toContainText(text.nextIn);
  // The first row of the list, and one more at the same time.
  await expect(page.getByTestId("summary-title")).toHaveText("Dentist");
  await expect(rows(page).first()).toContainText("Dentist");
  await expect(page.getByTestId("summary-more")).toHaveText("+1");
  // One link, named by the same facts.
  const name = (await page
    .getByRole("link", { name: /Dentist/ })
    .first()
    .textContent())!;
  for (const fact of ["Dentist", "40", "08:30", home.adultName.split(" ")[0]!]) {
    expect(name).toContain(fact);
  }
  // Its bars: the day by the half hour, two of them the dentist's, one marked as now.
  const bars = page.getByTestId("summary-bars-timeline");
  await expect(bars.locator("[data-bar]")).toHaveCount(30);
  await expect(bars.locator('[data-bar="filled"]')).toHaveCount(4);
  await expect(bars.locator("[data-now]")).toHaveCount(1);
});

test("012 AC-3.3 the minutes go down and the card moves on, without a reload", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  test.skip(!inLook(testInfo), "Today's design has no summary card.");
  const text = TEXT[languageOf(testInfo)];
  const home = await houseOfTwo("Countdown house", newcomer, outsider, languageOf(testInfo));
  await withoutLiveUpdates(page);
  await dayOf(home);
  await page.clock.install({ time: new Date(todayAt("07:50")) });
  await signInTo(page, outsider, "/");
  await hydrated(page);
  await expect(value(page)).toContainText("40");
  // From here on, Today is never asked for again.
  const asked: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/") asked.push(request.url());
  });
  await page.clock.runFor("01:00");
  await expect(value(page)).toContainText("39");
  // 08:28 and a few seconds.
  await page.clock.fastForward("37:05");
  await expect(value(page)).toContainText(/^2\D/);
  // 08:30: it has started, so the next one, by its time.
  await page.clock.fastForward("02:00");
  await expect(value(page)).toHaveText("16:30");
  await expect(card(page)).toContainText(text.nextAt);
  await expect(page.getByTestId("summary-title")).toHaveText("Parents meeting");
  await expect(card(page)).toContainText("Grandma");
  // After the last one: what else Today lists, with nothing to open.
  await page.clock.fastForward("08:00:00");
  await expect(value(page)).toHaveText("1");
  await expect(card(page)).toContainText(text.rest);
  await expect(page.locator('a[data-testid="summary-card"]')).toHaveCount(0);
  expect(asked).toEqual([]);
  // Past midnight the house's day has changed: Today is read again.
  await page.clock.fastForward("08:00:00");
  await expect.poll(() => asked.length).toBeGreaterThan(0);
});

test("012 AC-3.3 a new day is asked for once there's internet, and again if it isn't here yet", async ({
  page,
  context,
  newcomer,
  outsider,
}, testInfo) => {
  test.skip(!inLook(testInfo), "Today's design has no summary card.");
  const home = await houseOfTwo("Midnight house", newcomer, outsider, languageOf(testInfo));
  await withoutLiveUpdates(page);
  await dayOf(home);
  await page.clock.install({ time: new Date(todayAt("23:50")) });
  await signInTo(page, outsider, "/");
  await hydrated(page);
  await expect(value(page)).toHaveText("1");
  const asked: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/") asked.push(request.url());
  });
  // Past midnight with no internet: the screen stays, still about the day it's from.
  await context.setOffline(true);
  await page.clock.fastForward("15:00");
  const [year, month, day] = dayIn(0).split("-");
  await expect(card(page)).toContainText(`${day}/${month}/${year}`);
  expect(asked).toEqual([]);
  await context.setOffline(false);
  await expect.poll(() => asked.length).toBeGreaterThan(0);
  // The server's clock isn't there yet (it's still today for it): asked again, five times at most.
  // One more comes from the live updates, which also read Today when the internet is back.
  const minutes = async (count: number) => {
    for (let each = 0; each < count; each += 1) await page.clock.runFor("01:00");
    await page.waitForLoadState("networkidle");
  };
  await minutes(8);
  await expect.poll(() => asked.length).toBeGreaterThanOrEqual(5);
  const most = asked.length;
  expect(most).toBeLessThanOrEqual(6);
  await minutes(5);
  expect(asked.length).toBe(most);
  await expect(value(page)).toHaveText("1");
});

test("012 AC-3.6 with nothing today there's no card", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const home = await houseOfTwo("Quiet house", newcomer, outsider, languageOf(testInfo));
  await addEventTo(home.houseId, { title: "Fair", startOn: dayIn(2) });
  await signInTo(page, outsider, "/");
  await hydrated(page);
  await expect(page.getByTestId("today-coming-up")).toBeVisible();
  await expect(card(page)).toHaveCount(0);
});

test("012 AC-3.8 tapping the card opens the thing", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  test.skip(!inLook(testInfo), "Today's design has no summary card.");
  const home = await houseOfTwo("Tap house", newcomer, outsider, languageOf(testInfo));
  const { dentist, meeting } = await dayOf(home);
  await page.clock.install({ time: new Date(todayAt("07:50")) });
  await signInTo(page, outsider, "/");
  await hydrated(page);
  await card(page).click();
  await page.waitForURL(new RegExp(`/tasks/${dentist}$`));
  await page.goBack();
  await hydrated(page);
  await page.clock.fastForward("02:00:00");
  await expect(page.getByTestId("summary-title")).toHaveText("Parents meeting");
  await card(page).click();
  await page.waitForURL(new RegExp(`/events/${meeting}$`));
});

test("012 AC-6.5 the photo, emoji, name and nine sections are there, in order, on phones and on computers", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const home = await houseOfTwo("Full house", newcomer, outsider, languageOf(testInfo));
  await decorateHouse(home.houseId, "🏡");
  await dayOf(home);
  await addDefaultCategories(home.houseId);
  await addTaskTo(home.houseId, {
    title: "Pick up Yael",
    dueOn: dayIn(1),
    status: "waiting",
    assigneeId: home.adultId,
    assignedBy: home.adminId,
  });
  await addTaskTo(home.houseId, { title: "Fix the gate", dueOn: dayIn(1) });
  await addEventTo(home.houseId, { title: "Fair", startOn: dayIn(2) });
  const documentId = await addDocumentTo(home.houseId, {
    name: "Car insurance",
    type: "insurance",
    expiresOn: dayIn(12),
  });
  await linkRenewalTask(
    documentId,
    await addTaskTo(home.houseId, {
      title: "Car insurance",
      dueOn: dayIn(12),
      renewal: { documentId, kind: "renew" },
    }),
  );
  await addShoppingTo(home.houseId, { items: [{ name: "Milk", group: "dairy" }] });
  await addBillTo(home.houseId, {
    name: "Electricity",
    amount: 45000,
    category: "housing",
    payerId: home.adultId,
    frequency: "monthly",
    firstDueOn: dayIn(0),
    isFixed: true,
  });
  await addExpenseTo(home.houseId, {
    paidBy: home.adultId,
    category: "food_out",
    amount: 9450,
    paidOn: dayIn(0),
  });
  await addBudgetTo(home.houseId, "food_out", 10000, thisMonth());
  await page.clock.install({ time: new Date(todayAt("07:50")) });
  await signInTo(page, outsider, "/");

  const main = page.getByTestId("columns-main");
  const aside = page.getByTestId("columns-aside");
  const first = [
    main.getByTestId("house-emoji"),
    ...(inLook(testInfo) ? [card(page)] : []),
    main.locator('section[data-testid="today-waiting"]'),
    main.locator('section[data-testid="today-items"]'),
    main.locator('section[data-testid="today-open-pool"]'),
  ];
  const second = [
    ...["coming-up", "renewals", "shopping"].map((id) =>
      aside.locator(`section[data-testid="today-${id}"]`),
    ),
    aside.locator('section[aria-labelledby="waiting-bills"]'),
    aside.locator('section[data-testid="today-budget"]'),
    aside.locator('section[aria-labelledby="setup-checklist-title"]'),
  ];
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(main.locator("img").first()).toHaveAttribute("src", new RegExp(home.houseId));
    await expect(main.getByTestId("house-emoji")).toHaveText("🏡");
    await expect(main.getByText("Full house")).toBeVisible();
    const tops = [];
    for (const [index, part] of [...first, ...second].entries()) {
      await expect(part, `${width} px, part ${index}`).toBeVisible();
      tops.push((await part.boundingBox())!.y);
    }
    const sorted = (list: number[]) => [...list].sort((a, b) => a - b);
    const [left, right] = [tops.slice(0, first.length), tops.slice(first.length)];
    expect(left).toEqual(sorted(left));
    expect(right).toEqual(sorted(right));
    // One column on phones; two on computers.
    if (width < 1024) expect(right[0]).toBeGreaterThan(left.at(-1)!);
    else expect(right[0]).toBeLessThan(left.at(-1)!);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
});
