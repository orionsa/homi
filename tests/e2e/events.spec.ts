import type { Page, TestInfo } from "@playwright/test";

import { addEventTo, addKidTo, addTaskTo, expect, houseOfTwo, test } from "./fixtures";
import { hydrated, isHebrew, openNavigation, quickAdd, signInTo } from "./helpers";

// Spec 007, T012: Events — the list, the form, the event page with its
// tasks, and "Event" in "+" and the menu — on both phone profiles, in
// Hebrew and English.

const TEXT = {
  he: {
    events: "אירועים",
    upcoming: "קרובים",
    past: "שעברו",
    name: "שם האירוע",
    slot: "בשעות",
    allDay: "יום שלם",
    days: "כמה ימים",
    date: "תאריך",
    startTime: "מתחיל",
    endTime: "נגמר (לא חובה)",
    startOn: "היום הראשון",
    endOn: "היום האחרון",
    location: "מקום (לא חובה)",
    guestName: "שם האורח/ת",
    guest: (name: string) => `${name} (אורח/ת)`,
    removeGuest: (name: string) => `הסרת ${name}`,
    save: "שמירה",
    added: "האירוע נוסף",
    saved: "השינויים נשמרו",
    edit: "עריכה",
    tasks: "משימות",
    addTask: "הוספת משימה",
    linkTask: "קישור משימה",
    unlink: "הוצאה מהאירוע",
    linked: "המשימה קושרה",
    taskTitle: "מה צריך לעשות?",
    taskAdded: "המשימה נוספה",
    inEvent: (name: string) => `באירוע: ${name}`,
    open: "משימות פתוחות",
    delete: "מחיקת האירוע",
    deleted: "האירוע נמחק",
    deletedLink: "אירועים שנמחקו",
    restore: "שחזור",
    restored: "האירוע הוחזר",
    badTimes: "שעת הסיום צריכה להיות אחרי שעת ההתחלה, באותו יום.",
    statusWords: ["פתוחה", "אושרה", "בוצעה", "סטטוס", "מצב", "נוסף על ידי"],
  },
  en: {
    events: "Events",
    upcoming: "Upcoming",
    past: "Past",
    name: "Event name",
    slot: "Time slot",
    allDay: "All day",
    days: "Several days",
    date: "Date",
    startTime: "Starts",
    endTime: "Ends (optional)",
    startOn: "First day",
    endOn: "Last day",
    location: "Place (optional)",
    guestName: "Guest's name",
    guest: (name: string) => `${name} (guest)`,
    removeGuest: (name: string) => `Remove ${name}`,
    save: "Save",
    added: "Event added",
    saved: "Changes saved",
    edit: "Edit",
    tasks: "Tasks",
    addTask: "Add a task",
    linkTask: "Link a task",
    unlink: "Remove from the event",
    linked: "Task linked",
    taskTitle: "What needs doing?",
    taskAdded: "Task added",
    inEvent: (name: string) => `In the event: ${name}`,
    open: "Open pool",
    delete: "Delete event",
    deleted: "Event deleted",
    deletedLink: "Deleted events",
    restore: "Restore",
    restored: "Event restored",
    badTimes: "The end has to be after the start, on the same day.",
    statusWords: ["Open", "Accepted", "Done", "Status", "Owner", "Added by"],
  },
};

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");
const main = (page: Page) => page.getByRole("main");
const toasts = (page: Page) => page.getByRole("region", { name: /התראות|Notifications/ });
const eventRows = (page: Page, listName: string) =>
  main(page).getByRole("list", { name: listName }).getByRole("listitem");
/** The tasks inside the event's page. */
const eventTasks = (page: Page, text: (typeof TEXT)["en"]) =>
  main(page).getByRole("list", { name: text.tasks }).getByRole("listitem");
/** Picks one of a segmented control's choices (its label takes the tap). */
const choose = (page: Page, name: string) =>
  page.getByRole("radio", { name, exact: true }).locator("..").click();

/** A day `count` days from today in Israel, as YYYY-MM-DD. */
function dayFromToday(count: number): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date());
  const day = new Date(`${today}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() + count);
  return day.toISOString().slice(0, 10);
}
const shown = (day: string) => day.split("-").reverse().join("/");

/** Saves the event form and waits for the event's page. */
async function saveEvent(page: Page, text: (typeof TEXT)["en"], title: string) {
  await page.getByRole("button", { name: text.save, exact: true }).click();
  await expect(toasts(page).getByText(new RegExp(`${text.added}|${text.saved}`))).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
}

test("007 AC-6.1 adding a multi-day, a timed and an all-day event", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await houseOfTwo("Event kinds house", newcomer, outsider, languageOf(testInfo));
  await signInTo(page, newcomer, "/events");
  await hydrated(page);

  // "+" → Event: several days.
  await quickAdd(page, "event");
  await expect(page).toHaveURL(/\/events\/new/);
  await expect(page.getByLabel(text.name)).toBeFocused();
  await page.keyboard.type("Hotel vacation");
  await choose(page, text.days);
  await page.getByLabel(text.startOn).fill(dayFromToday(10));
  await page.getByLabel(text.endOn).fill(dayFromToday(14));
  await saveEvent(page, text, "Hotel vacation");
  await expect(main(page)).toContainText(`${shown(dayFromToday(10))} – ${shown(dayFromToday(14))}`);

  // A time slot, with a place.
  await page.goto("/events/new");
  await hydrated(page);
  await page.getByLabel(text.name).fill("Parents' meeting");
  await page.getByLabel(text.date, { exact: true }).first().fill(dayFromToday(2));
  await page.getByLabel(text.startTime).fill("18:00");
  await page.getByLabel(text.endTime).fill("19:30");
  await page.getByLabel(text.location).fill("School hall");
  await saveEvent(page, text, "Parents' meeting");
  await expect(main(page)).toContainText(`${shown(dayFromToday(2))} · 18:00–19:30`);
  await expect(main(page)).toContainText("School hall");

  // All day.
  await page.goto("/events/new");
  await hydrated(page);
  await page.getByLabel(text.name).fill("Sports day");
  await choose(page, text.allDay);
  await page.getByLabel(text.date, { exact: true }).last().fill(dayFromToday(5));
  await saveEvent(page, text, "Sports day");
  await expect(main(page)).toContainText(shown(dayFromToday(5)));

  // The list: soonest first.
  await page.goto("/events");
  await expect(eventRows(page, text.upcoming)).toHaveText([
    /Parents' meeting/,
    /Sports day/,
    /Hotel vacation/,
  ]);
});

test("007 AC-6.1 a last day before the first is refused and the form keeps what was typed", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await houseOfTwo("Event days house", newcomer, outsider, languageOf(testInfo));
  await signInTo(page, newcomer, "/events");
  await page.goto("/events/new");
  await hydrated(page);

  await page.getByLabel(text.name).fill("Camping trip");
  await choose(page, text.days);
  await page.getByLabel(text.startOn).fill(dayFromToday(9));
  await page.getByLabel(text.endOn).fill(dayFromToday(7));
  await page.getByLabel(text.location).fill("Lake shore");
  await page.getByLabel(text.guestName).fill("Grandma");
  await page.getByLabel(text.guestName).press("Enter");
  await page.getByRole("button", { name: text.save, exact: true }).click();

  // The message shows, and nothing typed is lost: fix the last day and save.
  await expect(main(page)).toContainText(text.badTimes);
  await expect(page.getByLabel(text.name)).toHaveValue("Camping trip");
  await expect(page.getByRole("radio", { name: text.days, exact: true })).toBeChecked();
  await expect(page.getByLabel(text.startOn)).toHaveValue(dayFromToday(9));
  await expect(page.getByLabel(text.endOn)).toHaveValue(dayFromToday(7));
  await expect(page.getByLabel(text.location)).toHaveValue("Lake shore");
  await expect(page.getByRole("button", { name: text.removeGuest("Grandma") })).toBeVisible();
  await page.getByLabel(text.endOn).fill(dayFromToday(11));
  await saveEvent(page, text, "Camping trip");
  await expect(main(page)).toContainText(text.guest("Grandma"));
});

test("007 AC-6.2 members and a guest as participants", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("Participants house", newcomer, outsider, languageOf(testInfo));
  await addKidTo(house.houseId, "Noam");
  const adminFirst = house.adminName.split(" ")[0] ?? house.adminName;
  await signInTo(page, newcomer, "/events/new");
  await hydrated(page);

  await page.getByLabel(text.name).fill("Grandma's birthday");
  await choose(page, text.allDay);
  await page.getByLabel(text.date, { exact: true }).last().fill(dayFromToday(7));
  await page.getByRole("checkbox", { name: adminFirst }).click();
  await page.getByRole("checkbox", { name: "Noam" }).click();
  // Enter adds the guest without sending the form.
  await page.getByLabel(text.guestName).fill("Grandma");
  await page.getByLabel(text.guestName).press("Enter");
  await page.getByLabel(text.guestName).fill("Uncle Avi");
  await page.getByLabel(text.guestName).press("Enter");
  await page.getByRole("button", { name: text.removeGuest("Uncle Avi") }).click();
  await saveEvent(page, text, "Grandma's birthday");

  await expect(main(page)).toContainText(adminFirst);
  await expect(main(page)).toContainText("Noam");
  await expect(main(page)).toContainText(text.guest("Grandma"));
  await expect(main(page)).not.toContainText("Uncle Avi");
  await expect(main(page)).not.toContainText(house.adultName);

  // The list shows them too.
  await page.goto("/events");
  await expect(eventRows(page, text.upcoming).first()).toContainText(text.guest("Grandma"));
});

test("007 AC-6.3 a task added inside the event shows there and in tasks with its name", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("Event tasks house", newcomer, outsider, languageOf(testInfo));
  const event = await addEventTo(house.houseId, {
    title: "Hotel vacation",
    startOn: dayFromToday(20),
    endOn: dayFromToday(24),
  });
  await signInTo(page, newcomer, `/events/${event}`);
  await hydrated(page);

  await page.getByRole("link", { name: text.addTask }).click();
  await expect(page).toHaveURL(/\/tasks\/new\?/);
  await expect(main(page)).toContainText(text.inEvent("Hotel vacation"));
  await hydrated(page);
  await page.getByLabel(text.taskTitle).fill("Pack the car");
  await page.getByRole("button", { name: text.save, exact: true }).click();
  await expect(toasts(page).getByText(text.taskAdded)).toBeVisible();

  // Back on the event's page, with the task.
  await expect(page).toHaveURL(new RegExp(`/events/${event}$`));
  await expect(eventTasks(page, text)).toHaveCount(1);
  await expect(eventTasks(page, text)).toContainText("Pack the car");

  // In Tasks, an ordinary open task with the event's name.
  await page.goto("/tasks?view=open");
  const row = main(page)
    .getByRole("list", { name: text.open })
    .getByRole("listitem")
    .filter({ hasText: "Pack the car" });
  await expect(row).toContainText("Hotel vacation");
  // The task's page links to its event.
  await row.getByRole("link").click();
  await expect(page.getByRole("heading", { level: 1, name: "Pack the car" })).toBeVisible();
  await main(page).getByRole("link", { name: "Hotel vacation", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/events/${event}$`));
});

test("007 AC-6.4 linking and unlinking an existing task", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("Link house", newcomer, outsider, languageOf(testInfo));
  const event = await addEventTo(house.houseId, { title: "Beach day", startOn: dayFromToday(6) });
  await addTaskTo(house.houseId, { title: "Buy sunscreen", dueOn: dayFromToday(5) });
  await signInTo(page, newcomer, `/events/${event}`);
  await hydrated(page);

  await page.getByRole("button", { name: text.linkTask }).click();
  const sheet = page.getByRole("dialog", { name: text.linkTask });
  await sheet.getByRole("button", { name: "Buy sunscreen" }).click();
  await expect(toasts(page).getByText(text.linked)).toBeVisible();
  await expect(eventTasks(page, text)).toHaveCount(1);
  const linked = eventTasks(page, text).filter({ hasText: "Buy sunscreen" });
  // Unchanged: still due on its day, still open.
  await expect(linked).toContainText(shown(dayFromToday(5)));

  await linked.getByRole("button", { name: text.unlink }).click();
  await expect(eventTasks(page, text)).toHaveCount(0);
  await page.goto("/tasks?view=open");
  const row = main(page).getByRole("listitem").filter({ hasText: "Buy sunscreen" });
  await expect(row).toContainText(shown(dayFromToday(5)));
  await expect(row).not.toContainText("Beach day");
});

test("007 AC-6.5 the events list and past events, and Events in the menu", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("Event list house", newcomer, outsider, languageOf(testInfo));
  await addEventTo(house.houseId, { title: "Next week's party", startOn: dayFromToday(7) });
  await addEventTo(house.houseId, { title: "Tomorrow's picnic", startOn: dayFromToday(1) });
  await addEventTo(house.houseId, {
    title: "Last week's trip",
    startOn: dayFromToday(-9),
    endOn: dayFromToday(-7),
  });
  await addEventTo(house.houseId, { title: "Yesterday's dinner", startOn: dayFromToday(-1) });
  await signInTo(page, newcomer, "/");
  await hydrated(page);

  const navigation = await openNavigation(page);
  await navigation.getByRole("link", { name: text.events }).click();
  await expect(page).toHaveURL(/\/events$/);
  await expect(eventRows(page, text.upcoming)).toHaveText([
    /Tomorrow's picnic/,
    /Next week's party/,
  ]);

  await page.getByRole("link", { name: text.past, exact: true }).click();
  await expect(page).toHaveURL(/\/events\?past=1$/);
  await expect(eventRows(page, text.past)).toHaveText([/Yesterday's dinner/, /Last week's trip/]);
});

test("007 AC-6.6 delete and restore an event, its tasks stay", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("Delete event house", newcomer, outsider, languageOf(testInfo));
  const event = await addEventTo(house.houseId, { title: "Garage sale", startOn: dayFromToday(3) });
  await addTaskTo(house.houseId, { title: "Price the toys", eventId: event });
  await signInTo(page, newcomer, `/events/${event}`);
  await hydrated(page);

  await page.getByRole("button", { name: text.delete }).click();
  await expect(toasts(page).getByText(text.deleted)).toBeVisible();
  await expect(page).toHaveURL(/\/events$/);
  await expect(main(page)).not.toContainText("Garage sale");

  // The task stays, without the event's name.
  await page.goto("/tasks?view=open");
  const row = main(page).getByRole("listitem").filter({ hasText: "Price the toys" });
  await expect(row).toBeVisible();
  await expect(row).not.toContainText("Garage sale");

  // Restored from "Deleted events": the name is back.
  await page.goto("/events");
  await page.getByRole("link", { name: text.deletedLink }).click();
  await hydrated(page);
  await main(page).getByRole("button", { name: text.restore }).click();
  await expect(toasts(page).getByText(text.restored)).toBeVisible();
  await page.goto("/tasks?view=open");
  await expect(
    main(page).getByRole("listitem").filter({ hasText: "Price the toys" }),
  ).toContainText("Garage sale");
  await page.goto("/events");
  await expect(eventRows(page, text.upcoming)).toHaveText([/Garage sale/]);
});

test("007 AC-6.7 the event page shows no owner or status", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("No owner house", newcomer, outsider, languageOf(testInfo));
  const event = await addEventTo(house.houseId, { title: "Movie night", startOn: dayFromToday(2) });
  await signInTo(page, newcomer, `/events/${event}`);
  await expect(page.getByRole("heading", { level: 1, name: "Movie night" })).toBeVisible();
  for (const word of [...text.statusWords, house.adminName, house.adultName]) {
    await expect(main(page)).not.toContainText(word);
  }
  // Edit and Delete are there for any adult; nothing marks it done.
  await expect(page.getByRole("link", { name: text.edit })).toBeVisible();
  await expect(page.getByRole("button", { name: text.delete })).toBeVisible();
});
