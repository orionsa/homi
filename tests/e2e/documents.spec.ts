import type { Page, TestInfo } from "@playwright/test";

import {
  auditOf,
  addBillTo,
  addDefaultCategories,
  addDocumentFile,
  addDocumentTo,
  addKidTo,
  addTaskTo,
  expect,
  houseOfTwo,
  leaveHouse,
  linkRenewalTask,
  renewalTasksOf,
  setBillEnd,
  test,
} from "./fixtures";
import {
  clearCookiesKeepingDesign,
  hydrated,
  isHebrew,
  openAsMember,
  openNavigation,
  signInTo,
} from "./helpers";

// Spec 010: Documents — the list, the form, a document's page — on both
// phone profiles, in Hebrew and English. Made-up names and dates only.

const TEXT = {
  he: {
    documents: "מסמכים",
    add: "הוספת מסמך",
    empty: /כאן שומרים את כל מה שבבית שפג תוקפו/,
    type: "סוג",
    name: "שם",
    whose: { member: "של מישהו מהבית", car: "של רכב", house: "של הבית" },
    member: "של מי",
    car: "רכב",
    expiresOn: "תאריך תפוגה",
    leadDays: "כמה ימים לפני להתחיל את החידוש",
    notes: "הערות (לא חובה)",
    save: "שמירה",
    added: "המסמך נוסף",
    nameMissing: "צריך לתת שם למסמך.",
    groups: { renewSoon: "לחדש בקרוב", later: "בהמשך", expired: "פג תוקף" },
    types: ["ביטוח", "אחריות", "טסט", "רישיון נהיגה", "דרכון", "תעודת זהות", "אחר"],
    insurance: "ביטוח",
    passport: "דרכון",
    warranty: "אחריות",
    open: "במשימות הפתוחות",
    hasIt: (name: string) => `אצל ${name}`,
    inMonths: /בעוד \d+ ימים/,
    expiredYesterday: "פג אתמול",
    renewPassport: /חידוש:\s*\W*Passport/,
    warrantyEnds: /סוף אחריות:\s*\W*Fridge warranty/,
    leadDaysValue: "90 ימים לפני",
    bill: "חשבון מקושר (לא חובה)",
    billDocuments: "מסמכים",
    filterMember: "של מי",
    filterCar: "רכב",
    filterType: "סוג",
    clear: "ניקוי הסינון",
    edit: "עריכה",
    delete: "מחיקת המסמך",
    deleted: "המסמך נמחק",
    undo: "ביטול",
    restored: "המסמך הוחזר",
    saved: "השינויים נשמרו",
    deletedLink: "מסמכים שנמחקו",
    restore: "שחזור",
    history: "חידושים קודמים",
    noHistory: "עוד לא היו חידושים.",
  },
  en: {
    documents: "Documents",
    add: "Add a document",
    empty: /Keep everything in the house that expires here/,
    type: "Type",
    name: "Name",
    whose: { member: "A member", car: "A car", house: "The house" },
    member: "Who",
    car: "Car",
    expiresOn: "Expiry date",
    leadDays: "Start the renewal this many days before",
    notes: "Notes (optional)",
    save: "Save",
    added: "Document added",
    nameMissing: "Give the document a name.",
    groups: { renewSoon: "Renew soon", later: "Later", expired: "Expired" },
    types: ["Insurance", "Warranty", "Car test", "Driving licence", "Passport", "ID card", "Other"],
    insurance: "Insurance",
    passport: "Passport",
    warranty: "Warranty",
    open: "Open pool",
    hasIt: (name: string) => `${name} has it`,
    inMonths: /in \d+ days/,
    expiredYesterday: "expired yesterday",
    renewPassport: /Renew:\s*\W*Passport/,
    warrantyEnds: /Warranty ends:\s*\W*Fridge warranty/,
    leadDaysValue: "90 days before",
    bill: "Linked bill (optional)",
    billDocuments: "Documents",
    filterMember: "Whose",
    filterCar: "Car",
    filterType: "Type",
    clear: "Clear filters",
    edit: "Edit",
    delete: "Delete document",
    deleted: "Document deleted",
    undo: "Undo",
    restored: "Document restored",
    saved: "Changes saved",
    deletedLink: "Deleted documents",
    restore: "Restore",
    history: "Past renewals",
    noHistory: "No renewals yet.",
  },
};

type Text = (typeof TEXT)["en"];

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");
const main = (page: Page) => page.getByRole("main");
const toasts = (page: Page) => page.getByRole("region", { name: /התראות|Notifications/ });
const group = (page: Page, name: string) =>
  main(page).getByRole("list", { name, exact: true }).getByRole("listitem");
/** The car's field: a text field with suggestions. */
const carField = (page: Page, text: Text) =>
  page.getByRole("combobox", { name: text.car, exact: true });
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

/** Fills the form's first fields: type, name and expiry date. */
async function fillDocument(
  page: Page,
  text: Text,
  document: { type: string; name: string; expiresOn: string },
) {
  await page.getByLabel(text.type, { exact: true }).selectOption({ label: document.type });
  await page.getByLabel(text.name, { exact: true }).fill(document.name);
  await page.getByLabel(text.expiresOn).fill(document.expiresOn);
}

/** Saves the form and waits for the document's page. */
async function saveDocument(page: Page, text: Text, name: string) {
  await page.getByRole("button", { name: text.save, exact: true }).click();
  await expect(toasts(page).getByText(text.added)).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

test("010 AC-1.1 an adult adds a document and sees it in the list; 010 AC-3.4 with no documents, one line and Add", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await houseOfTwo("Documents house", newcomer, outsider, languageOf(testInfo));
  await signInTo(page, newcomer, "/documents");
  await hydrated(page);

  // Documents is in the menu, after Events.
  const navigation = await openNavigation(page);
  const links = await navigation.getByRole("link").allTextContents();
  const events = links.findIndex((link) => /אירועים|Events/.test(link));
  expect(links[events + 1]).toContain(text.documents);
  await page.keyboard.press("Escape");

  // Empty: one line on what it's for, and Add.
  await expect(main(page).getByText(text.empty)).toBeVisible();
  await main(page).getByRole("link", { name: text.add }).click();
  await expect(page).toHaveURL(/\/documents\/new$/);
  await hydrated(page);

  await fillDocument(page, text, {
    type: text.insurance,
    name: "Car insurance",
    expiresOn: dayFromToday(150),
  });
  await choose(page, text.whose.car);
  await carField(page, text).fill("Mazda 3");
  await carField(page, text).press("Enter");
  await saveDocument(page, text, "Car insurance");

  await page.goto("/documents");
  const later = group(page, text.groups.later);
  await expect(later).toHaveCount(1);
  await expect(later.first()).toContainText("Car insurance");
  await expect(later.first()).toContainText("Mazda 3");
  await expect(later.first()).toContainText(shown(dayFromToday(150)));
  await expect(later.first()).toContainText(text.inMonths);
});

test("010 AC-1.2 the type choices are in the member's language", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await houseOfTwo("Document types house", newcomer, outsider, languageOf(testInfo));
  await signInTo(page, newcomer, "/documents/new");
  await hydrated(page);
  await expect(page.getByLabel(text.type, { exact: true }).locator("option")).toHaveText(
    text.types,
  );
});

test("010 AC-1.3 a document can be a member's, a car's or the house's, not two; 010 AC-1.6 notes are saved and shown", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("Document owners house", newcomer, outsider, languageOf(testInfo));
  await addKidTo(house.houseId, "Noam");
  await signInTo(page, newcomer, "/documents/new");
  await hydrated(page);

  // A car typed, then the member chosen instead: only the member is saved.
  await fillDocument(page, text, {
    type: text.passport,
    name: "Passport",
    expiresOn: dayFromToday(400),
  });
  await choose(page, text.whose.car);
  await carField(page, text).fill("Fiat");
  await carField(page, text).press("Enter");
  await choose(page, text.whose.member);
  await page.getByLabel(text.member, { exact: true }).selectOption({ label: "Noam" });
  await page.getByLabel(text.notes).fill("Renew at the post office.\nBring a photo.");
  await saveDocument(page, text, "Passport");
  await expect(main(page)).toContainText("Noam");
  await expect(main(page)).not.toContainText("Fiat");
  await expect(main(page)).toContainText("Renew at the post office.");
  await expect(main(page)).toContainText("Bring a photo.");

  // The house's: no owner.
  await page.goto("/documents/new");
  await hydrated(page);
  await fillDocument(page, text, {
    type: text.insurance,
    name: "Home insurance",
    expiresOn: dayFromToday(300),
  });
  await saveDocument(page, text, "Home insurance");
  await expect(main(page)).toContainText(text.whose.house);
});

test("010 AC-1.4 a car name already used is suggested", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("Document cars house", newcomer, outsider, languageOf(testInfo));
  await addDocumentTo(house.houseId, {
    name: "Car insurance",
    type: "insurance",
    expiresOn: dayFromToday(200),
    carLabel: "Mazda 3",
  });
  await signInTo(page, newcomer, "/documents/new");
  await hydrated(page);
  await choose(page, text.whose.car);
  await carField(page, text).fill("maz");
  await expect(page.getByRole("option", { name: "Mazda 3", exact: true })).toBeVisible();
  await page.getByRole("option", { name: "Mazda 3", exact: true }).click();
  await fillDocument(page, text, {
    type: TEXT[languageOf(testInfo)].types[2]!,
    name: "Car test",
    expiresOn: dayFromToday(250),
  });
  await saveDocument(page, text, "Car test");
  await expect(main(page)).toContainText("Mazda 3");
});

test("010 AC-1.8 the lead time can be changed from 30", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await houseOfTwo("Document lead house", newcomer, outsider, languageOf(testInfo));
  await signInTo(page, newcomer, "/documents/new");
  await hydrated(page);
  await expect(page.getByLabel(text.leadDays)).toHaveValue("30");

  // 60 days away with 90 days' lead: inside its window, so "Renew soon" at once.
  await fillDocument(page, text, {
    type: text.passport,
    name: "Passport",
    expiresOn: dayFromToday(60),
  });
  await page.getByLabel(text.leadDays).fill("90");
  await saveDocument(page, text, "Passport");
  await expect(main(page)).toContainText(text.leadDaysValue);
  await expect(main(page)).toContainText(text.open);
  await page.goto("/documents");
  await expect(group(page, text.groups.renewSoon).first()).toContainText("Passport");
});

test("010 AC-1.9 a past expiry date is saved as expired with its renewal task", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await houseOfTwo("Document expired house", newcomer, outsider, languageOf(testInfo));
  await signInTo(page, newcomer, "/documents/new");
  await hydrated(page);
  await fillDocument(page, text, {
    type: text.warranty,
    name: "Fridge warranty",
    expiresOn: dayFromToday(-1),
  });
  await saveDocument(page, text, "Fridge warranty");
  await expect(main(page).getByRole("link", { name: text.warrantyEnds })).toBeVisible();

  await page.goto("/documents");
  const expired = group(page, text.groups.expired);
  await expect(expired.first()).toContainText("Fridge warranty");
  await expect(expired.first()).toContainText(text.expiredYesterday);
  await expect(expired.first()).toContainText(text.open);

  // A refused save keeps what was typed.
  await page.goto("/documents/new");
  await hydrated(page);
  await page.getByLabel(text.notes).fill("Kept");
  await page.getByRole("button", { name: text.save, exact: true }).click();
  await expect(main(page)).toContainText(text.nameMissing);
  await expect(page.getByLabel(text.notes)).toHaveValue("Kept");
});

test("010 AC-3.1 the list shows renew soon, later and expired; 010 AC-3.2 a row's state is in words", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("Document groups house", newcomer, outsider, languageOf(testInfo));
  const kid = await addKidTo(house.houseId, "Noam");
  await addDocumentTo(house.houseId, {
    name: "Late insurance",
    type: "insurance",
    expiresOn: dayFromToday(200),
  });
  await addDocumentTo(house.houseId, {
    name: "Early insurance",
    type: "insurance",
    expiresOn: dayFromToday(100),
  });
  await addDocumentTo(house.houseId, {
    name: "Old warranty",
    type: "warranty",
    expiresOn: dayFromToday(-40),
  });
  await addDocumentTo(house.houseId, {
    name: "New warranty",
    type: "warranty",
    expiresOn: dayFromToday(-3),
  });
  const passport = await addDocumentTo(house.houseId, {
    name: "Passport",
    type: "passport",
    expiresOn: dayFromToday(10),
    memberId: kid,
  });
  const taken = await addDocumentTo(house.houseId, {
    name: "Licence",
    type: "licence",
    expiresOn: dayFromToday(20),
  });
  const licenceTask = await addTaskTo(house.houseId, {
    title: "Licence",
    dueOn: dayFromToday(20),
    status: "accepted",
    assigneeId: house.adultId,
    renewal: { documentId: taken, kind: "renew" },
  });
  await linkRenewalTask(taken, licenceTask);
  await signInTo(page, newcomer, "/documents");
  await hydrated(page);
  // Opening the list doesn't make tasks: the passport's comes from the job or a save.
  expect(await renewalTasksOf(passport)).toEqual([]);

  const headings = await main(page).getByRole("heading", { level: 2 }).allTextContents();
  expect(headings).toEqual([text.groups.renewSoon, text.groups.later, text.groups.expired]);
  await expect(group(page, text.groups.renewSoon)).toHaveText([/Passport/, /Licence/]);
  await expect(group(page, text.groups.later)).toHaveText([/Early insurance/, /Late insurance/]);
  await expect(group(page, text.groups.expired)).toHaveText([/New warranty/, /Old warranty/]);

  // The licence's task is taken: who has it, in words.
  const adultFirst = house.adultName.split(" ")[0]!;
  await expect(group(page, text.groups.renewSoon).nth(1)).toContainText(text.hasIt(adultFirst));
  // The passport is Noam's: his name on the row.
  await expect(group(page, text.groups.renewSoon).first()).toContainText("Noam");
});

test("010 AC-3.5 a document's page shows its fields, its renewal task and past renewals", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("Document page house", newcomer, outsider, languageOf(testInfo));
  const kid = await addKidTo(house.houseId, "Noam");
  await signInTo(page, newcomer, "/documents/new");
  await hydrated(page);
  await fillDocument(page, text, {
    type: text.passport,
    name: "Passport",
    expiresOn: dayFromToday(10),
  });
  await choose(page, text.whose.member);
  await page.getByLabel(text.member, { exact: true }).selectOption({ label: "Noam" });
  await page.getByLabel(text.notes).fill("Kept in the drawer");
  await saveDocument(page, text, "Passport");

  await expect(main(page)).toContainText(text.passport);
  await expect(main(page)).toContainText("Noam");
  await expect(main(page)).toContainText(shown(dayFromToday(10)));
  await expect(main(page)).toContainText("Kept in the drawer");
  await expect(main(page)).toContainText(text.open);
  await expect(main(page)).toContainText(text.noHistory);
  expect(kid).toBeTruthy();

  // Its renewal task opens from the page.
  await main(page).getByRole("link", { name: text.renewPassport }).click();
  await expect(page).toHaveURL(/\/tasks\/[0-9a-f-]+$/);
});

/** A house with money set up and a yearly car insurance bill, paid 300 days ago, so next in about 65 days. */
async function houseWithBill(
  name: string,
  admin: Parameters<typeof houseOfTwo>[1],
  adult: Parameters<typeof houseOfTwo>[2],
  language: "he" | "en",
) {
  const house = await houseOfTwo(name, admin, adult, language);
  await addDefaultCategories(house.houseId);
  const bill = await addBillTo(house.houseId, {
    name: "Car insurance payment",
    amount: 240000,
    category: "car",
    payerId: house.adminId,
    frequency: "yearly",
    firstDueOn: dayFromToday(-300),
    isFixed: true,
  });
  return { house, bill };
}

test("010 AC-1.7 a document linked to a bill shows it, and the bill shows the document", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await houseWithBill("Document bill house", newcomer, outsider, languageOf(testInfo));
  await signInTo(page, newcomer, "/documents/new");
  await hydrated(page);
  await fillDocument(page, text, {
    type: text.insurance,
    name: "Car insurance",
    expiresOn: dayFromToday(150),
  });
  await page.getByLabel(text.bill).selectOption({ label: "Car insurance payment" });
  await saveDocument(page, text, "Car insurance");

  // The document shows the bill's name and amount, and opens it.
  const billLink = main(page).getByRole("link", { name: /Car insurance payment/ });
  await expect(billLink).toContainText("2,400.00");
  await billLink.click();
  await expect(page).toHaveURL(/\/money\/bills\/[0-9a-f-]+$/);

  // The bill lists the document, and opens it.
  const documents = main(page).getByRole("list", { name: text.billDocuments, exact: true });
  await documents.getByRole("link", { name: "Car insurance", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Car insurance" })).toBeVisible();
});

test("010 AC-6.5 ending the bill hides the link, restoring it brings it back", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const { house, bill } = await houseWithBill(
    "Document ended bill house",
    newcomer,
    outsider,
    languageOf(testInfo),
  );
  const document = await addDocumentTo(house.houseId, {
    name: "Car insurance",
    type: "insurance",
    expiresOn: dayFromToday(150),
    billId: bill,
  });
  await signInTo(page, newcomer, `/documents/${document}`);
  const billLink = main(page).getByRole("link", { name: /Car insurance payment/ });
  await expect(billLink).toBeVisible();

  // Ended: the document no longer shows it, and the form doesn't offer it.
  await setBillEnd(bill, dayFromToday(-1));
  await page.goto(`/documents/${document}`);
  await expect(page.getByRole("heading", { level: 1, name: "Car insurance" })).toBeVisible();
  await expect(billLink).toHaveCount(0);
  await page.goto("/documents/new");
  await expect(page.getByLabel(text.bill).locator("option")).toHaveCount(1);

  // The end taken away: back.
  await setBillEnd(bill, null);
  await page.goto(`/documents/${document}`);
  await expect(billLink).toBeVisible();
});

test("010 AC-3.3 filters by member, car and type combine and clear", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo(
    "Document filters house",
    newcomer,
    outsider,
    languageOf(testInfo),
  );
  const noam = await addKidTo(house.houseId, "Noam");
  await addDocumentTo(house.houseId, {
    name: "Noam's passport",
    type: "passport",
    expiresOn: dayFromToday(300),
    memberId: noam,
  });
  await addDocumentTo(house.houseId, {
    name: "Noam's ID",
    type: "id_card",
    expiresOn: dayFromToday(400),
    memberId: noam,
  });
  await addDocumentTo(house.houseId, {
    name: "Car insurance",
    type: "insurance",
    expiresOn: dayFromToday(200),
    carLabel: "Mazda 3",
  });
  await addDocumentTo(house.houseId, {
    name: "Car test",
    type: "car_test",
    expiresOn: dayFromToday(250),
    carLabel: "Mazda 3",
  });
  await addDocumentTo(house.houseId, {
    name: "Fridge warranty",
    type: "warranty",
    expiresOn: dayFromToday(100),
  });
  await signInTo(page, newcomer, "/documents");
  await hydrated(page);
  const rows = () => main(page).getByRole("listitem");
  await expect(rows()).toHaveCount(5);

  // By Noam: only his two.
  await page.getByLabel(text.filterMember, { exact: true }).selectOption({ label: "Noam" });
  await expect(page).toHaveURL(/member=/);
  await expect(rows()).toHaveCount(2);
  // And the type Passport: still his passport.
  await page.getByLabel(text.filterType, { exact: true }).selectOption({ label: text.passport });
  await expect(page).toHaveURL(/member=.*type=passport/);
  await expect(rows()).toHaveText([/Noam's passport/]);
  // Clear: everything.
  await main(page).getByRole("link", { name: text.clear }).click();
  await expect(page).toHaveURL(/\/documents$/);
  await expect(rows()).toHaveCount(5);

  // By the car: its two.
  await page.getByLabel(text.filterCar, { exact: true }).selectOption({ label: "Mazda 3" });
  await expect(rows()).toHaveText([/Car insurance/, /Car test/]);
});

test("010 AC-6.1 an adult changes every field and the change is in the house's history", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("Document edit house", newcomer, outsider, languageOf(testInfo));
  await addKidTo(house.houseId, "Noam");
  const document = await addDocumentTo(house.houseId, {
    name: "Passport",
    type: "passport",
    expiresOn: dayFromToday(300),
    carLabel: "Mazda 3",
    notes: "Old notes",
  });
  await signInTo(page, outsider, `/documents/${document}`);
  await main(page).getByRole("link", { name: text.edit, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/documents/${document}/edit$`));
  await hydrated(page);
  await expect(page.getByLabel(text.name, { exact: true })).toHaveValue("Passport");
  await expect(carField(page, text)).toBeAttached();

  await page.getByLabel(text.type, { exact: true }).selectOption({ label: text.warranty });
  await page.getByLabel(text.name, { exact: true }).fill("Fridge warranty");
  await choose(page, text.whose.member);
  await page.getByLabel(text.member, { exact: true }).selectOption({ label: "Noam" });
  await page.getByLabel(text.expiresOn).fill(dayFromToday(320));
  await page.getByLabel(text.leadDays).fill("60");
  await page.getByLabel(text.notes).fill("New notes");
  await page.getByRole("button", { name: text.save, exact: true }).click();
  await expect(toasts(page).getByText(text.saved)).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Fridge warranty" })).toBeVisible();
  await expect(main(page)).toContainText(text.warranty);
  await expect(main(page)).toContainText("Noam");
  await expect(main(page)).not.toContainText("Mazda 3");
  await expect(main(page)).toContainText(shown(dayFromToday(320)));
  await expect(main(page)).toContainText("New notes");

  // In the house's history, by the adult who changed it.
  const history = await auditOf(document);
  const update = history.findLast((entry) => entry.action === "update");
  expect(update?.actorMemberId).toBe(house.adultId);
  expect(update?.after).toMatchObject({
    name: "Fridge warranty",
    type: "warranty",
    car_label: null,
    lead_days: 60,
    notes: "New notes",
  });
});

test("010 AC-4.6 moving the expiry date by a few days moves the open task's due date", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await houseOfTwo("Document move house", newcomer, outsider, languageOf(testInfo));
  await signInTo(page, newcomer, "/documents/new");
  await hydrated(page);
  await fillDocument(page, text, {
    type: text.passport,
    name: "Passport",
    expiresOn: dayFromToday(10),
  });
  await saveDocument(page, text, "Passport");
  const document = page.url().split("/").pop()!;
  expect((await renewalTasksOf(document)).map((task) => task.dueOn)).toEqual([dayFromToday(10)]);

  await page.goto(`/documents/${document}/edit`);
  await hydrated(page);
  await page.getByLabel(text.expiresOn).fill(dayFromToday(13));
  await page.getByRole("button", { name: text.save, exact: true }).click();
  await expect(toasts(page).getByText(text.saved)).toBeVisible();
  await expect(main(page)).toContainText(shown(dayFromToday(13)));
  // Still one task, now due on the new date.
  const tasks = await renewalTasksOf(document);
  expect(tasks.map((task) => [task.status, task.dueOn])).toEqual([["open", dayFromToday(13)]]);
});

test("010 AC-6.2 deleting a document removes it from the list and cancels its open task; undo brings it back", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await houseOfTwo("Document delete house", newcomer, outsider, languageOf(testInfo));
  await signInTo(page, newcomer, "/documents/new");
  await hydrated(page);
  await fillDocument(page, text, {
    type: text.passport,
    name: "Passport",
    expiresOn: dayFromToday(10),
  });
  await saveDocument(page, text, "Passport");
  const document = page.url().split("/").pop()!;
  await hydrated(page);

  await main(page).getByRole("button", { name: text.delete }).click();
  await expect(page).toHaveURL(/\/documents$/);
  await expect(toasts(page).getByText(text.deleted)).toBeVisible();
  await expect(main(page).getByRole("link", { name: /Passport/ })).toHaveCount(0);
  expect((await renewalTasksOf(document)).map((task) => task.status)).toEqual(["cancelled"]);

  // Undo: back, with a new renewal task in the open pool.
  await toasts(page).getByRole("button", { name: text.undo }).click();
  await expect(toasts(page).getByText(text.restored)).toBeVisible();
  // Its row: in the new look the summary card links to it too (spec 012).
  await expect(
    main(page)
      .getByRole("listitem")
      .getByRole("link", { name: /Passport/ }),
  ).toBeVisible();
  expect((await renewalTasksOf(document)).map((task) => task.status)).toEqual([
    "cancelled",
    "open",
  ]);
});

test("010 AC-6.3 restoring a document inside its window creates a new renewal task", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await houseOfTwo("Document restore house", newcomer, outsider, languageOf(testInfo));
  await signInTo(page, newcomer, "/documents/new");
  await hydrated(page);
  await fillDocument(page, text, {
    type: text.passport,
    name: "Passport",
    expiresOn: dayFromToday(10),
  });
  await saveDocument(page, text, "Passport");
  const document = page.url().split("/").pop()!;
  await hydrated(page);
  await main(page).getByRole("button", { name: text.delete }).click();
  await expect(page).toHaveURL(/\/documents$/);

  await main(page).getByRole("link", { name: text.deletedLink }).click();
  await expect(page).toHaveURL(/\/documents\/deleted$/);
  await hydrated(page);
  const row = main(page).getByRole("listitem").filter({ hasText: "Passport" });
  await row.getByRole("button", { name: text.restore }).click();
  await expect(toasts(page).getByText(text.restored)).toBeVisible();
  await expect(main(page).getByRole("listitem")).toHaveCount(0);

  await page.goto("/documents");
  await expect(group(page, text.groups.renewSoon).first()).toContainText(text.open);
  expect((await renewalTasksOf(document)).map((task) => task.status)).toEqual([
    "cancelled",
    "open",
  ]);
});

// T014: a document's file, in the form and on its page (AC-1.5, AC-2.1,
// AC-2.3, AC-2.4, AC-6.4). Small generated files only, no personal data.

const FILE_TEXT = {
  he: {
    open: "פתיחה",
    replace: "החלפה",
    remove: "הסרה",
    attach: "צירוף קובץ",
    attached: "הקובץ צורף",
    removed: "הקובץ הוסר",
    idOnly: "לביטחונכם, ב־Homi שומרים רק את תאריך התפוגה של תעודות מזהות, אף פעם לא סריקה.",
    notesIdHint: "לא לכתוב כאן את מספר המסמך.",
    tooBig: "הקובץ גדול מדי. קובץ PDF יכול להיות עד 3MB.",
    wrongType: "בחרו קובץ PDF או תמונה.",
    willBeRemoved: "הקובץ יוסר",
    confirmRemove: "שמירה והסרת הקובץ",
    cancel: "ביטול",
    idCard: "תעודת זהות",
  },
  en: {
    open: "Open",
    replace: "Replace",
    remove: "Remove",
    attach: "Attach a file",
    attached: "File attached",
    removed: "File removed",
    idOnly: "For your safety, Homi keeps only the expiry date of ID documents, never a scan.",
    notesIdHint: "Don't write the document's number here.",
    tooBig: "The file is too big. A PDF can be up to 3 MB.",
    wrongType: "Choose a PDF or a photo.",
    willBeRemoved: "The file will be removed",
    confirmRemove: "Save and remove the file",
    cancel: "Cancel",
    idCard: "ID card",
  },
};

/** A small file that starts as a PDF does: Homi checks only its type, size and first bytes. */
function pdfFile(name: string, size = 2000) {
  const buffer = Buffer.alloc(size, 0x20);
  buffer.write("%PDF-1.7\n");
  return { name, mimeType: "application/pdf", buffer };
}

/** A real picture, drawn by the browser, so the phone-side shrinking can read it. */
async function pngFile(page: Page, name: string) {
  const png = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 800;
    canvas.height = 600;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#0f766e";
    context.fillRect(0, 0, 800, 600);
    return canvas.toDataURL("image/png").split(",")[1]!;
  });
  return { name, mimeType: "image/png", buffer: Buffer.from(png, "base64") };
}

const fileInput = (page: Page) => page.getByTestId("document-file");
const openLink = (page: Page, open: string) => main(page).getByRole("link", { name: open });

test("010 AC-1.5 an adult attaches a PDF and a photo and opens them; a big PDF and a .docx are refused", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const files = FILE_TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("Document file house", newcomer, outsider, languageOf(testInfo));
  const document = await addDocumentTo(house.houseId, {
    name: "Car insurance",
    type: "insurance",
    expiresOn: dayFromToday(200),
  });

  // In the form: chosen, then saved with the document.
  await signInTo(page, newcomer, `/documents/${document}/edit`);
  await hydrated(page);
  await fileInput(page).setInputFiles(pdfFile("policy.pdf"));
  await expect(main(page).getByText("policy.pdf")).toBeVisible();
  await page.getByRole("button", { name: text.save, exact: true }).click();
  await expect(toasts(page).getByText(text.saved)).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Car insurance" })).toBeVisible();
  const pdf = openLink(page, files.open);
  await expect(pdf).toHaveAttribute("target", "_blank");
  await expect(pdf).toHaveAttribute(
    "href",
    new RegExp(`^/document-files/${house.houseId}/documents/${document}/[0-9a-f-]{36}\\.pdf$`),
  );
  const opened = await page.request.get((await pdf.getAttribute("href"))!);
  expect(opened.status()).toBe(200);
  expect(opened.headers()["content-type"]).toBe("application/pdf");

  // On its page: a photo, made smaller on the phone, stored at once.
  await hydrated(page);
  await fileInput(page).setInputFiles(await pngFile(page, "receipt.png"));
  await expect(toasts(page).getByText(files.attached)).toBeVisible();
  await expect(openLink(page, files.open)).toHaveAttribute("href", /\.(webp|jpg)$/);
  await expect(main(page).getByText(/^receipt\.(webp|jpg)$/)).toBeVisible();
  const photo = await page.request.get((await openLink(page, files.open).getAttribute("href"))!);
  expect(photo.status()).toBe(200);
  expect(photo.headers()["content-type"]).toMatch(/^image\/(webp|jpeg)$/);

  // Refused, saying what's allowed.
  await fileInput(page).setInputFiles(pdfFile("big.pdf", 3 * 1024 * 1024 + 1));
  await expect(main(page).getByRole("alert")).toHaveText(files.tooBig);
  await fileInput(page).setInputFiles({
    name: "letter.docx",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    buffer: Buffer.from("PK"),
  });
  await expect(main(page).getByRole("alert")).toHaveText(files.wrongType);
  await expect(main(page).getByText(/^receipt\.(webp|jpg)$/)).toBeVisible();
});

test("010 AC-6.4 replacing a file shows the new one, removing it shows none", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const files = FILE_TEXT[languageOf(testInfo)];
  const house = await houseOfTwo(
    "Document replace house",
    newcomer,
    outsider,
    languageOf(testInfo),
  );
  const document = await addDocumentTo(house.houseId, {
    name: "Car insurance",
    type: "insurance",
    expiresOn: dayFromToday(200),
  });
  const old = await addDocumentFile(house.houseId, document, {
    type: "application/pdf",
    name: "old-policy.pdf",
  });
  await signInTo(page, outsider, `/documents/${document}`);
  await hydrated(page);
  await expect(openLink(page, files.open)).toHaveAttribute("href", `/document-files/${old}`);
  await expect(main(page).getByRole("button", { name: files.replace })).toBeVisible();

  await fileInput(page).setInputFiles(pdfFile("new-policy.pdf"));
  await expect(toasts(page).getByText(files.attached)).toBeVisible();
  await expect(main(page).getByText("new-policy.pdf")).toBeVisible();
  await expect(main(page).getByText("old-policy.pdf")).toHaveCount(0);
  await expect(openLink(page, files.open)).not.toHaveAttribute("href", `/document-files/${old}`);
  // The old file is kept, but no longer opens.
  expect((await page.request.get(`/document-files/${old}`)).status()).toBe(404);

  const current = (await openLink(page, files.open).getAttribute("href"))!;
  await main(page).getByRole("button", { name: files.remove }).click();
  await expect(toasts(page).getByText(files.removed)).toBeVisible();
  await expect(main(page).getByRole("button", { name: files.attach })).toBeVisible();
  await expect(openLink(page, files.open)).toHaveCount(0);
  expect((await page.request.get(current)).status()).toBe(404);
});

test("010 AC-2.1 an ID document has no file field and says why; 010 AC-2.4 an ID document's notes hint not to write its number", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const files = FILE_TEXT[languageOf(testInfo)];
  await houseOfTwo("Document ID house", newcomer, outsider, languageOf(testInfo));
  await signInTo(page, newcomer, "/documents/new");
  await hydrated(page);
  // Insurance: a file field, and no hint in the notes.
  await expect(fileInput(page)).toBeAttached();
  await expect(main(page).getByText(files.notesIdHint)).toHaveCount(0);

  for (const type of text.types.slice(3, 6)) {
    await page.getByLabel(text.type, { exact: true }).selectOption({ label: type });
    await expect(fileInput(page)).toHaveCount(0);
    await expect(main(page).getByText(files.idOnly)).toBeVisible();
    await expect(page.getByLabel(text.notes)).toHaveAccessibleDescription(files.notesIdHint);
  }

  await fillDocument(page, text, {
    type: text.passport,
    name: "Passport",
    expiresOn: dayFromToday(400),
  });
  await saveDocument(page, text, "Passport");
  // Its page has no file either, and says why.
  await expect(main(page).getByText(files.idOnly)).toBeVisible();
  await expect(fileInput(page)).toHaveCount(0);
});

test("010 AC-2.3 changing to an ID type warns that the file will be removed and drops it", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const files = FILE_TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("Document type house", newcomer, outsider, languageOf(testInfo));
  const document = await addDocumentTo(house.houseId, {
    name: "Car insurance",
    type: "insurance",
    expiresOn: dayFromToday(200),
  });
  const path = await addDocumentFile(house.houseId, document, {
    type: "application/pdf",
    name: "policy.pdf",
  });
  await signInTo(page, newcomer, `/documents/${document}/edit`);
  await hydrated(page);
  await expect(main(page).getByText("policy.pdf")).toBeVisible();
  await page.getByLabel(text.type, { exact: true }).selectOption({ label: files.idCard });

  // Asked first; Cancel keeps everything as it was.
  await page.getByRole("button", { name: text.save, exact: true }).click();
  const dialog = page.getByRole("alertdialog", { name: files.willBeRemoved });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: files.cancel }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`/documents/${document}/edit$`));
  expect((await page.request.get(`/document-files/${path}`)).status()).toBe(200);

  // Saving: the file is gone from the document, and its address answers not found.
  await page.getByRole("button", { name: text.save, exact: true }).click();
  await page
    .getByRole("alertdialog", { name: files.willBeRemoved })
    .getByRole("button", { name: files.confirmRemove })
    .click();
  await expect(toasts(page).getByText(text.saved)).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/documents/${document}$`));
  await expect(main(page).getByText(files.idOnly)).toBeVisible();
  await expect(main(page).getByText("policy.pdf")).toHaveCount(0);
  expect((await page.request.get(`/document-files/${path}`)).status()).toBe(404);
});

// T023 (AC-8.1, AC-8.4): another house's documents, and a member who left.

test("010 AC-8.1 House B gets not found for House A's document and its file address", async ({
  page,
  newcomer,
  outsider,
  member,
}, testInfo) => {
  const language = isHebrew(testInfo.project.use.locale) ? "he" : "en";
  // House A: the newcomer's house of two, with a document and its PDF.
  const house = await houseOfTwo("Access house", newcomer, outsider, language);
  const documentId = await addDocumentTo(house.houseId, {
    name: "Home insurance",
    type: "insurance",
    expiresOn: "2030-01-01",
  });
  const path = await addDocumentFile(house.houseId, documentId, {
    type: "application/pdf",
    name: "policy.pdf",
  });

  // Its own adult opens the file.
  await signInTo(page, newcomer, `/documents/${documentId}`);
  expect((await page.request.get(`/document-files/${path}`)).status()).toBe(200);
  await clearCookiesKeepingDesign(page.context());

  // A member of another house: "page not found" for both addresses.
  await openAsMember(page, member, `/documents/${documentId}`);
  await expect(page.getByRole("heading", { name: /הדף לא נמצא|Page not found/ })).toBeVisible();
  await expect(page.getByText("Home insurance")).toHaveCount(0);
  expect((await page.request.get(`/document-files/${path}`)).status()).toBe(404);
  await page.goto(`/documents/${documentId}/edit`);
  await expect(page.getByRole("heading", { name: /הדף לא נמצא|Page not found/ })).toBeVisible();
});

test("010 AC-8.4 a removed member's documents show as former member", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const language = isHebrew(testInfo.project.use.locale) ? "he" : "en";
  const house = await houseOfTwo("Former member house", newcomer, outsider, language);
  const documentId = await addDocumentTo(house.houseId, {
    name: "Driving licence",
    type: "licence",
    expiresOn: "2030-01-01",
    memberId: house.adultId,
  });
  await leaveHouse(house.adultId);

  await signInTo(page, newcomer, "/documents");
  await hydrated(page);
  const first = house.adultName.split(" ")[0]!;
  const former = language === "he" ? `${first} (לשעבר)` : `${first} (former member)`;
  const row = page.getByRole("main").getByRole("link", { name: /Driving licence/ });
  await expect(row).toContainText(former);
  await row.click();
  await page.waitForURL(`**/documents/${documentId}`);
  await expect(page.getByRole("main")).toContainText(former);
});
