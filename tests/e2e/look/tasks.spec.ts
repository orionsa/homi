import type { Page, TestInfo } from "@playwright/test";

import { addTaskTo, expect, houseOfTwo, test } from "../fixtures";
import { designOf, hydrated, isHebrew, signInTo } from "../helpers";
import { dayIn } from "../house-clock";

// Spec 012, T007: Tasks and the calendar in the new look. What the lists and
// the calendar show is spec 007's tests (tests/e2e/tasks-*.spec.ts and
// calendar.spec.ts), which run in both designs.

const TEXT = {
  he: {
    dueThisWeek: "לביצוע השבוע",
    letters: "אבגדהוש",
    accept: "אישור",
    today: "היום",
    next: { week: "השבוע הבא", month: "החודש הבא" },
  },
  en: {
    dueThisWeek: "Due this week",
    letters: "SMTWTFS",
    accept: "Accept",
    today: "Today",
    next: { week: "Next week", month: "Next month" },
  },
};

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");
const inLook = (testInfo: TestInfo) => designOf(testInfo) === "look";
const card = (page: Page) => page.getByTestId("summary-card");
const value = (page: Page) => page.getByTestId("summary-value");

test("012 AC-3.1 My tasks opens with this week's count, and the other lists have no card", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const home = await houseOfTwo("Week house", newcomer, outsider, languageOf(testInfo));
  const mine = { assigneeId: home.adultId, assignedBy: home.adminId };
  // Two for today, one of them waiting for an answer; one in the next week and one without a date.
  await addTaskTo(home.houseId, {
    title: "Call the plumber",
    dueOn: dayIn(0),
    status: "accepted",
    ...mine,
  });
  await addTaskTo(home.houseId, {
    title: "Pick up Yael",
    dueOn: dayIn(0),
    status: "waiting",
    ...mine,
  });
  await addTaskTo(home.houseId, {
    title: "Fix the gate",
    dueOn: dayIn(7),
    status: "accepted",
    ...mine,
  });
  await addTaskTo(home.houseId, { title: "Sort the photos", status: "accepted", ...mine });
  // Someone else's, and one nobody has.
  await addTaskTo(home.houseId, {
    title: "Pay the rent",
    dueOn: dayIn(0),
    status: "accepted",
    assigneeId: home.adminId,
  });
  await addTaskTo(home.houseId, { title: "Water the plants", dueOn: dayIn(0) });
  await signInTo(page, outsider, "/tasks");
  await hydrated(page);
  if (!inLook(testInfo)) {
    await expect(page.getByText("Call the plumber")).toBeVisible();
    await expect(card(page)).toHaveCount(0);
    return;
  }
  await expect(card(page)).toContainText(text.dueThisWeek);
  await expect(value(page)).toHaveText("2");
  // Seven days with their letters, from Sunday, and today marked with its two blocks.
  const bars = page.getByTestId("summary-bars-columns");
  await expect(bars).toHaveText(text.letters);
  const weekday = new Date(`${dayIn(0)}T00:00:00Z`).getUTCDay();
  await expect(bars.locator("[data-current]")).toHaveText(text.letters[weekday]!);
  await expect(bars.locator('[data-bar="filled"]')).toHaveCount(2);
  // Above the lists.
  const top = (await card(page).boundingBox())!;
  const waiting = (await page.locator("section[aria-labelledby=waiting-for-me]").boundingBox())!;
  expect(waiting.y).toBeGreaterThanOrEqual(top.y + top.height);
  // Accepting moves a task between the two lists; it's still one of this week's.
  await page.getByRole("button", { name: text.accept, exact: true }).click();
  await expect(page.locator("section[aria-labelledby=waiting-for-me]")).toHaveCount(0);
  await expect(value(page)).toHaveText("2");
  for (const view of ["open", "all", "done"]) {
    await page.goto(`/tasks?view=${view}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await hydrated(page);
    await expect(card(page), view).toHaveCount(0);
  }
});

test("012 AC-3.9 the calendar's week and month are on the coloured card and move as before", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await houseOfTwo("Calendar house", newcomer, outsider, languageOf(testInfo));
  await signInTo(page, outsider, "/tasks/calendar");
  for (const view of ["week", "month"] as const) {
    await page.goto(view === "week" ? "/tasks/calendar" : "/tasks/calendar?view=month");
    await hydrated(page);
    const panel = page.getByTestId("hero-panel");
    await expect(panel).toHaveCSS(
      "background-color",
      inLook(testInfo) ? /^rgb\((10, 78, 107|13, 90, 122)\)$/ : "rgba(0, 0, 0, 0)",
    );
    const period = panel.locator("[aria-live=polite]");
    const now = (await period.textContent())!;
    await panel.getByRole("link", { name: text.next[view] }).click();
    await expect(page).toHaveURL(/date=\d{4}-\d\d-\d\d/);
    await expect(period).not.toHaveText(now);
    await panel.getByRole("link", { name: text.today, exact: true }).click();
    await expect(page).not.toHaveURL(/date=/);
    await expect(period).toHaveText(now);
  }
});
