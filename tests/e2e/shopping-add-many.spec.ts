import type { Page, TestInfo } from "@playwright/test";

import {
  addDefaultCategories,
  addFinishedTrip,
  addQuickListTo,
  addShoppingTo,
  currentTripOf,
  expect,
  houseOfTwo,
  test,
  tripItemsOf,
  type E2eHouse,
  type E2eNewcomer,
} from "./fixtures";
import {
  addToShopping,
  firstJoin,
  hydrated,
  isHebrew,
  quietNetwork,
  quickAdd,
  shoppingAddButton,
  shoppingField,
  signInTo,
} from "./helpers";

// Spec 014, T004: many items at once on a list, in shopping mode and in "+".
// Each test has a house of its own. How the lines are read and saved is in
// src/lib/item-lines.test.ts and tests/integration/shopping-add-many.test.ts.

const TEXT = {
  he: {
    supermarket: "סופרמרקט",
    pharmacy: "בית מרקחת",
    list: "רשימה",
    // The owner's list (AC-1.3).
    lines: ["חלב", "ביצים", "עגבניה", "נייר טואלט", "2 פיתות", "חסה 2"],
    names: { eggs: "ביצים", pita: "פיתות", lettuce: "חסה" },
    addItems: (count: number) => `הוספת ${count} פריטים`,
    addOne: "הוספת פריט אחד",
    addNone: "הוספה",
    added: (count: number) => (count === 1 ? "נוסף פריט אחד" : `נוספו ${count} פריטים`),
    updated: "עודכן פריט אחד",
    unchanged: "פריט אחד כבר ברשימה",
    tooLong: "ארוך מדי (עד 60 תווים)",
    tooMany: "אפשר להוסיף עד 100 פריטים בבת אחת.",
    notSaved: "לא נשמר. אפשר לנסות שוב.",
    tryAgain: "לנסות שוב",
    ended: "הרשימה הזאת הסתיימה בינתיים",
    notFound: "לא מצאנו את זה. ייתכן שזה נמחק.",
    finishedHere: "הרשימה המהירה הזאת הסתיימה",
    deletedHere: "הרשימה הזאת נמחקה",
    deleteList: "מחיקת הרשימה",
    typedToCopy: "מה שהקלדת, להעתקה",
    alreadyOnList: "הפריט כבר ברשימה. אפשר לשנות כאן את הכמות.",
    dairy: "מוצרי חלב וביצים",
    other: "אחר",
    milk: "חלב",
    yoghurt: "יוגורט",
    yoghurtTyped: "יוג",
    rice: "אורז",
    tahini: "עוגיות טחינה",
  },
  en: {
    supermarket: "Supermarket",
    pharmacy: "Pharmacy",
    list: "List",
    lines: ["milk", "eggs", "tomato", "toilet paper", "2 pita bread", "lettuce 2"],
    names: { eggs: "eggs", pita: "pita bread", lettuce: "lettuce" },
    addItems: (count: number) => `Add ${count} items`,
    addOne: "Add 1 item",
    addNone: "Add",
    added: (count: number) => `${count} added`,
    updated: "1 updated",
    unchanged: "1 already on the list",
    tooLong: "Too long (up to 60 characters)",
    tooMany: "Up to 100 items at a time.",
    notSaved: "Not saved. Try again.",
    tryAgain: "Try again",
    ended: "This list was finished in the meantime",
    notFound: "This wasn't found. It may have been deleted.",
    finishedHere: "This quick list is finished",
    deletedHere: "This list was deleted",
    deleteList: "Delete list",
    typedToCopy: "What you typed, to copy",
    alreadyOnList: "This is already on the list. You can change its quantity here.",
    dairy: "Dairy and eggs",
    other: "Other",
    milk: "Milk",
    yoghurt: "Yoghurt",
    yoghurtTyped: "yog",
    rice: "rice",
    tahini: "tahini cookies",
  },
};

type Text = (typeof TEXT)["he" | "en"];
const textOf = (testInfo: TestInfo): Text =>
  TEXT[isHebrew(testInfo.project.use.locale) ? "he" : "en"];

async function shoppingHouse(
  newcomer: E2eNewcomer,
  outsider: E2eNewcomer,
  testInfo: TestInfo,
  shopping: Parameters<typeof addShoppingTo>[1] = {},
) {
  const language = isHebrew(testInfo.project.use.locale) ? "he" : "en";
  const house = await houseOfTwo("Many items house", newcomer, outsider, language);
  await addDefaultCategories(house.houseId);
  const list = await addShoppingTo(house.houseId, shopping);
  return { house, list };
}

async function open(page: Page, login: E2eNewcomer, path: string) {
  await signInTo(page, login, path);
  await hydrated(page);
}

const row = (page: Page, name: string) =>
  page.getByRole("main").getByRole("button", { name: new RegExp(`^\\W*${name}`) });
const group = (page: Page, name: string) => page.getByRole("region", { name });

/** Every message on screen, without the marks that keep typed names in their own direction. */
const messages = async (page: Page) =>
  (await page.getByRole("status").allTextContents()).join("\n").replace(/[\u2066-\u2069]/g, "");

/** Pastes as a person does. */
const paste = (page: Page, text: string) =>
  shoppingField(page).evaluate((element, pasted) => {
    element.focus();
    document.execCommand("insertText", false, pasted);
  }, text);

/** Counts what the page sends to the app's actions, but not the suggestions asked for while typing. */
function countAdds(page: Page) {
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.headers()["next-action"]) {
      const body = request.postData() ?? "";
      if (body.includes("tripId")) sent.push(body);
    }
  });
  return { count: () => sent.length };
}

/** Makes every action fail, as if the connection dropped. */
async function dropConnection(page: Page): Promise<() => Promise<void>> {
  const handler = async (route: import("@playwright/test").Route) => {
    if (route.request().method() === "POST" && route.request().headers()["next-action"]) {
      await route.abort("internetdisconnected");
    } else {
      await route.fallback();
    }
  };
  await page.route("**/*", handler);
  return () => page.unroute("**/*", handler);
}

const quantities = async (tripId: string) =>
  Object.fromEntries((await tripItemsOf(tripId)).map((item) => [item.name, item.quantity]));

test("014 AC-1.1 014 AC-1.2 014 AC-1.3 a pasted list is counted, then added with one tap", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = textOf(testInfo);
  const { list } = await shoppingHouse(newcomer, outsider, testInfo);
  await open(page, newcomer, `/shopping/lists/${list.listId}`);
  const adds = countAdds(page);
  // Nothing typed, or only empty lines: nothing to add.
  const button = page.getByRole("main").getByRole("button", { name: text.addNone, exact: true });
  await expect(button).toBeDisabled();
  await shoppingField(page).press("Enter");
  await expect(button).toBeDisabled();
  await shoppingField(page).fill("");

  // Enter and pasting make lines; nothing is added yet.
  await shoppingField(page).pressSequentially(text.lines[0]!);
  await expect(shoppingAddButton(page)).toHaveText(text.addOne);
  await shoppingField(page).press("Enter");
  await paste(page, `${text.lines.slice(1, 3).join("\n")}\n\n${text.lines.slice(3).join("\n")}\n`);
  await expect(shoppingAddButton(page)).toHaveText(text.addItems(6));
  expect(adds.count()).toBe(0);
  expect(await tripItemsOf(list.tripId)).toEqual([]);

  // One tap, one call to the app.
  await shoppingAddButton(page).click();
  await expect.poll(() => messages(page)).toContain(text.added(6));
  await expect(row(page, text.names.pita)).toContainText("2");
  await expect(row(page, text.names.lettuce)).toContainText("2");
  await expect(shoppingField(page)).toHaveValue("");
  await expect(shoppingField(page)).toBeFocused();
  expect(adds.count()).toBe(1);
  const saved = await quantities(list.tripId);
  expect(Object.keys(saved)).toHaveLength(6);
  expect(saved).toMatchObject({
    [text.names.eggs]: null,
    [text.names.pita]: "2",
    [text.names.lettuce]: "2",
  });
});

test("014 AC-1.6 with one line a suggestion is added at once, with its typed quantity", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = textOf(testInfo);
  const { list } = await shoppingHouse(newcomer, outsider, testInfo, {
    regulars: [{ name: text.yoghurt, group: "dairy", quantity: "6" }],
  });
  await open(page, newcomer, `/shopping/lists/${list.listId}`);
  await shoppingField(page).pressSequentially(`3 ${text.yoghurtTyped}`);
  await page.getByRole("option", { name: text.yoghurt, exact: true }).click();
  await expect(group(page, text.dairy)).toContainText(text.yoghurt);
  await expect(shoppingField(page)).toHaveValue("");
  expect(await quantities(list.tripId)).toEqual({ [text.yoghurt]: "3" });
});

test("014 AC-1.7 with several lines a suggestion completes its line; 014 AC-2.3 a new name goes under Other", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = textOf(testInfo);
  const { list } = await shoppingHouse(newcomer, outsider, testInfo, {
    regulars: [{ name: text.yoghurt, group: "dairy", quantity: "6" }],
  });
  await open(page, newcomer, `/shopping/lists/${list.listId}`);
  await shoppingField(page).pressSequentially(`${text.tahini}\n2 ${text.yoghurtTyped}`);
  await page.getByRole("option", { name: text.yoghurt, exact: true }).click();
  await expect(shoppingField(page)).toHaveValue(`${text.tahini}\n${text.yoghurt} 2`);
  expect(await tripItemsOf(list.tripId)).toEqual([]);

  await shoppingAddButton(page).click();
  await expect(group(page, text.dairy)).toContainText(text.yoghurt);
  await expect(group(page, text.other)).toContainText(text.tahini);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await quantities(list.tripId)).toEqual({ [text.tahini]: null, [text.yoghurt]: "2" });
});

test("014 AC-1.8 many lines work the same in shopping mode and in plus", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = textOf(testInfo);
  const { list } = await shoppingHouse(newcomer, outsider, testInfo, {
    otherLists: [text.pharmacy],
  });
  await open(page, newcomer, `/shopping/lists/${list.listId}/shop`);
  await addToShopping(page, `${text.lines[0]}\n${text.lines[4]}`);
  await expect.poll(() => messages(page)).toContain(text.added(2));
  await expect(group(page, text.other).getByRole("checkbox")).toHaveCount(2);

  await page.goto("/members");
  await hydrated(page);
  await quickAdd(page, "shopping");
  await page.waitForURL((url) => url.pathname === "/shopping/add");
  await hydrated(page);
  // Typed first, then another list chosen: the text stays and goes there.
  await shoppingField(page).fill(`${text.rice}\n${text.lines[5]}`);
  await page.getByLabel(text.list, { exact: true }).selectOption({ label: text.pharmacy });
  await expect(shoppingField(page)).toHaveValue(`${text.rice}\n${text.lines[5]}`);
  await shoppingAddButton(page).click();
  await page.waitForURL((url) => url.pathname === "/members");
  await expect.poll(() => messages(page)).toContain(`${text.pharmacy}: ${text.added(2)}`);
  expect(await quantities(list.others[0]!.tripId)).toEqual({
    [text.rice]: null,
    [text.names.lettuce]: "2",
  });
  expect(Object.keys(await quantities(list.tripId))).toHaveLength(2);
});

test("014 AC-3.1 repeats update or stay, and 014 AC-3.2 a single line already there opens the item", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = textOf(testInfo);
  const { list } = await shoppingHouse(newcomer, outsider, testInfo, {
    items: [
      { name: text.names.lettuce, group: "produce" },
      { name: text.milk, group: "dairy", quantity: "3" },
    ],
  });
  await open(page, newcomer, `/shopping/lists/${list.listId}`);
  await addToShopping(page, `${text.names.lettuce} 2\n${text.milk}\n${text.rice}`);
  await expect
    .poll(() => messages(page))
    .toContain([text.added(1), text.updated, text.unchanged].join(" · "));
  await expect(row(page, text.names.lettuce)).toContainText("2");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await quantities(list.tripId)).toEqual({
    [text.names.lettuce]: "2",
    [text.milk]: "3",
    [text.rice]: null,
  });

  await addToShopping(page, text.milk);
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByText(text.alreadyOnList)).toBeVisible();
});

test("014 AC-3.4 a line too long or too many lines: it says so, and the text stays", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = textOf(testInfo);
  const { list } = await shoppingHouse(newcomer, outsider, testInfo);
  await open(page, newcomer, `/shopping/lists/${list.listId}`);
  const long = `${text.rice} ${"x".repeat(60)}`;
  await addToShopping(page, `${text.milk}\n${long}`);
  const alert = page.getByRole("main").getByRole("alert");
  await expect(alert).toContainText(text.tooLong);
  // Which line it is.
  await expect(alert).toContainText(long.slice(0, 40));
  await expect(shoppingField(page)).toHaveValue(`${text.milk}\n${long}`);
  await expect(shoppingField(page)).toHaveAttribute("aria-invalid", "true");

  const many = Array.from({ length: 101 }, (_, index) => `${text.rice} ${index}x`).join("\n");
  await shoppingField(page).fill(many);
  await expect(alert).toHaveCount(0);
  await shoppingAddButton(page).click();
  await expect(alert).toHaveText(text.tooMany);
  await expect(shoppingField(page)).toHaveValue(many);
  expect(await tripItemsOf(list.tripId)).toEqual([]);
});

test("014 AC-3.5 with no connection nothing is added and the text stays, to try again", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = textOf(testInfo);
  const { list } = await shoppingHouse(newcomer, outsider, testInfo);
  await open(page, newcomer, `/shopping/lists/${list.listId}`);
  const reconnect = await dropConnection(page);
  await addToShopping(page, `${text.milk}\n${text.rice}`);
  await expect(page.getByText(text.notSaved).first()).toBeVisible();
  await expect(shoppingField(page)).toHaveValue(`${text.milk}\n${text.rice}`);
  expect(await tripItemsOf(list.tripId)).toEqual([]);

  await reconnect();
  await page.getByRole("button", { name: text.tryAgain }).click();
  await expect(row(page, text.rice)).toBeVisible();
  await expect(shoppingField(page)).toHaveValue("");
  expect(Object.keys(await quantities(list.tripId))).toHaveLength(2);
});

test("014 AC-1.5 a suggestion with a number in its name brings no quantity", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = textOf(testInfo);
  const { list } = await shoppingHouse(newcomer, outsider, testInfo, {
    regulars: [{ name: "7 up", group: "drinks" }],
  });
  await open(page, newcomer, `/shopping/lists/${list.listId}`);
  const suggestion = page.getByRole("option", { name: "7 up", exact: true });
  await shoppingField(page).pressSequentially(`${text.rice}\n7 up`);
  await suggestion.click();
  await expect(shoppingField(page)).toHaveValue(`${text.rice}\n7 up`);
  await shoppingField(page).fill("");
  await shoppingField(page).pressSequentially("7 up");
  await suggestion.click();
  await expect(row(page, "7 up")).toBeVisible();
  expect(await quantities(list.tripId)).toEqual({ "7 up": null });
});

test("014 AC-3.1 a suggestion someone else just added gets the quantity typed", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = textOf(testInfo);
  const { list } = await shoppingHouse(newcomer, outsider, testInfo, {
    regulars: [{ name: text.yoghurt, group: "dairy", quantity: "6" }],
  });
  await open(page, newcomer, `/shopping/lists/${list.listId}`);
  await shoppingField(page).pressSequentially(`3 ${text.yoghurtTyped}`);
  const suggestion = page.getByRole("option", { name: text.yoghurt, exact: true });
  await expect(suggestion).toBeVisible();
  const elsewhere = await page.context().newPage();
  await elsewhere.goto(`/shopping/lists/${list.listId}`);
  await hydrated(elsewhere);
  await addToShopping(elsewhere, text.yoghurt);
  await expect(row(elsewhere, text.yoghurt)).toBeVisible();
  await elsewhere.close();

  await suggestion.click();
  await expect(page.getByRole("dialog").getByText(text.alreadyOnList)).toBeVisible();
  expect(await quantities(list.tripId)).toEqual({ [text.yoghurt]: "3" });
});

test("014 AC-3.5 in plus, trying again adds to the list chosen now", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = textOf(testInfo);
  const { list } = await shoppingHouse(newcomer, outsider, testInfo, {
    otherLists: [text.pharmacy],
  });
  await signInTo(page, newcomer, "/shopping/add?back=%2Fshopping", "/shopping/add");
  await hydrated(page);
  const reconnect = await dropConnection(page);
  await addToShopping(page, `${text.milk}\n${text.rice}`);
  await expect(page.getByText(text.notSaved).first()).toBeVisible();
  await page.getByLabel(text.list, { exact: true }).selectOption({ label: text.pharmacy });
  await reconnect();
  await page.getByRole("button", { name: text.tryAgain }).click();
  await page.waitForURL((url) => url.pathname === "/shopping");
  await expect.poll(() => messages(page)).toContain(`${text.pharmacy}: ${text.added(2)}`);
  expect(Object.keys(await quantities(list.others[0]!.tripId))).toHaveLength(2);
  expect(await tripItemsOf(list.tripId)).toEqual([]);
});

test("014 a second tap while saving does nothing, and lines typed meanwhile stay", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = textOf(testInfo);
  const { list } = await shoppingHouse(newcomer, outsider, testInfo);
  await open(page, newcomer, `/shopping/lists/${list.listId}`);
  const adds = countAdds(page);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/*", async (route) => {
    if (route.request().postData()?.includes("tripId")) await held;
    await route.fallback();
  });
  await addToShopping(page, `${text.milk}\n${text.names.eggs}`);
  await expect(shoppingAddButton(page)).toBeDisabled();
  await shoppingAddButton(page).click({ force: true });
  await shoppingField(page).press("ControlOrMeta+End");
  await shoppingField(page).pressSequentially(`\n${text.rice}`);
  release();
  await expect(row(page, text.names.eggs)).toBeVisible();
  await expect(shoppingField(page)).toHaveValue(text.rice);
  await expect(shoppingAddButton(page)).toBeEnabled();
  expect(adds.count()).toBe(1);
  expect(Object.keys(await quantities(list.tripId))).toHaveLength(2);
});

test("014 a list finished while typing: the text stays, and Add goes to the new one", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = textOf(testInfo);
  const { house, list } = await shoppingHouse(newcomer, outsider, testInfo);
  // No live updates here, or the screen could show the new list before the tap.
  await page.routeWebSocket(/realtime/, () => {});
  await open(page, newcomer, `/shopping/lists/${list.listId}`);
  await shoppingField(page).fill(`${text.milk}\n${text.rice}`);
  // The other adult finishes it; this screen doesn't know yet.
  await addFinishedTrip(house.houseId, list.listId, {
    finishedBy: house.adultId,
    storeName: text.pharmacy,
    must: 1000,
    notMust: 0,
    finishedAt: new Date(),
    items: [{ name: text.names.eggs, group: "dairy", bought: true }],
  });
  const newTrip = await currentTripOf(list.listId);
  await shoppingAddButton(page).click();
  await expect(page.getByText(text.ended).first()).toBeVisible();
  await expect(shoppingField(page)).toHaveValue(`${text.milk}\n${text.rice}`);
  await expect(async () => {
    await shoppingAddButton(page).click({ timeout: 1_000 });
    await expect(row(page, text.rice)).toBeVisible({ timeout: 2_000 });
  }).toPass();
  expect(Object.keys(await quantities(newTrip))).toHaveLength(2);
  expect(Object.keys(await quantities(list.tripId))).toEqual([text.names.eggs]);
});

/** Finishes a quick list as the other adult, with one thing bought. */
const finishQuick = (house: E2eHouse, listId: string, text: Text) =>
  addFinishedTrip(house.houseId, listId, {
    finishedBy: house.adultId,
    storeName: text.pharmacy,
    must: 1000,
    notMust: 0,
    finishedAt: new Date(),
    items: [{ name: text.names.eggs, group: "dairy", bought: true }],
  });

/** Deletes a list with its button, in another tab. A recurring list has it in its settings. */
async function deleteElsewhere(page: Page, listId: string, text: Text, settings = "") {
  const elsewhere = await page.context().newPage();
  await elsewhere.goto(`/shopping/lists/${listId}${settings}`);
  await hydrated(elsewhere);
  await elsewhere.getByRole("button", { name: text.deleteList }).click();
  await elsewhere.waitForURL((url) => url.pathname === "/shopping");
  await elsewhere.close();
}

/** The screen draws itself again, as when the phone wakes: no tap on Add. */
const wake = (page: Page) =>
  page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));

/** The kept text as a person copies it: selected, with its line breaks. */
async function expectToCopy(page: Page, text: Text, typed: string) {
  await expect(page.getByRole("heading", { name: text.typedToCopy })).toBeVisible();
  const kept = page.getByRole("main").getByText(typed.split("\n")[0]!);
  await expect(kept).toBeVisible();
  const selected = await kept.evaluate((element) => {
    const selection = window.getSelection()!;
    selection.selectAllChildren(element);
    return selection.toString();
  });
  expect(selected.trim()).toBe(typed);
}

for (const [where, path] of [
  ["on its page", ""],
  ["in shopping mode", "/shop"],
] as const) {
  test(`014 AC-3.6 text typed into a quick list stays when the list is finished, ${where}`, async ({
    page,
    newcomer,
    outsider,
  }, testInfo) => {
    const text = textOf(testInfo);
    const { house } = await shoppingHouse(newcomer, outsider, testInfo);
    const quick = await addQuickListTo(house.houseId);
    // No live updates here, or the screen could change before the tap.
    await page.routeWebSocket(/realtime/, () => {});
    await open(page, newcomer, `/shopping/lists/${quick.listId}${path}`);
    const typed = `${text.milk}\n${text.lines[4]}\n${text.rice}`;
    await shoppingField(page).fill(typed);
    await finishQuick(house, quick.listId, text);
    await shoppingAddButton(page).click();
    await expect(page.getByText(text.finishedHere)).toBeVisible();
    await expectToCopy(page, text, typed);
    // Nothing was added.
    expect(Object.keys(await quantities(quick.tripId))).toEqual([text.names.eggs]);
  });

  test(`014 AC-3.6 text typed into a quick list stays when the list is deleted, ${where}`, async ({
    page,
    newcomer,
    outsider,
  }, testInfo) => {
    const text = textOf(testInfo);
    const { house } = await shoppingHouse(newcomer, outsider, testInfo);
    const quick = await addQuickListTo(house.houseId);
    await page.routeWebSocket(/realtime/, () => {});
    await open(page, newcomer, `/shopping/lists/${quick.listId}${path}`);
    const typed = `${text.milk}\n${text.lines[4]}\n${text.rice}`;
    await shoppingField(page).fill(typed);
    await deleteElsewhere(page, quick.listId, text);
    await shoppingAddButton(page).click();
    await expect(page.getByText(text.deletedHere)).toBeVisible();
    await expectToCopy(page, text, typed);
    expect(await tripItemsOf(quick.tripId)).toEqual([]);
  });
}

test("014 AC-3.6 text stays when the screen changes by itself, and goes once the person leaves", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = textOf(testInfo);
  const { house } = await shoppingHouse(newcomer, outsider, testInfo);
  const quick = await addQuickListTo(house.houseId);
  const other = await addQuickListTo(house.houseId);
  await page.routeWebSocket(/realtime/, () => {});
  await open(page, newcomer, `/shopping/lists/${quick.listId}`);
  await shoppingField(page).fill(`${text.milk}\n${text.rice}`);
  await finishQuick(house, quick.listId, text);
  await wake(page);
  await expect(page.getByText(text.finishedHere)).toBeVisible();
  await expectToCopy(page, text, `${text.milk}\n${text.rice}`);

  // Leaving and coming back: the text is gone.
  await page.getByRole("main").getByRole("link").click();
  await page.waitForURL((url) => url.pathname === "/shopping");
  await page.goBack();
  await expect(page.getByText(text.finishedHere)).toBeVisible();
  await expect(page.getByText(text.typedToCopy)).toHaveCount(0);

  // Another list, reached by tapping, never shows it; with nothing typed the screen is as before.
  await page.getByRole("main").getByRole("link").click();
  await page.waitForURL((url) => url.pathname === "/shopping");
  // Supermarket first, then the quick list that's left.
  await page.getByRole("main").getByRole("listitem").nth(1).getByRole("button").click();
  await page.waitForURL((url) => url.pathname === `/shopping/lists/${other.listId}`);
  await expect(shoppingField(page)).toHaveValue("");
  await shoppingField(page).fill("\n  \n");
  await finishQuick(house, other.listId, text);
  await wake(page);
  await expect(page.getByText(text.finishedHere)).toBeVisible();
  await expect(page.getByText(text.typedToCopy)).toHaveCount(0);
});

test("014 AC-3.6 text typed into a recurring list that's deleted stays too; plus stays on its list", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = textOf(testInfo);
  const { list } = await shoppingHouse(newcomer, outsider, testInfo, {
    otherLists: [text.pharmacy],
  });
  const pharmacy = list.others[0]!;
  await page.routeWebSocket(/realtime/, () => {});
  await open(page, newcomer, `/shopping/lists/${pharmacy.listId}`);
  // "+" is open on the same list, in another tab.
  const plus = await page.context().newPage();
  await plus.goto(`/shopping/add?list=${pharmacy.listId}`);
  await hydrated(plus);
  // Hebrew and English lines together.
  const typed = `${TEXT.he.milk}\n2 pita bread`;
  await shoppingField(page).fill(typed);
  await shoppingField(plus).fill(typed);
  await deleteElsewhere(page, pharmacy.listId, text, "/settings");
  await shoppingAddButton(page).click();
  await expect(page.getByText(text.deletedHere)).toBeVisible();
  await expectToCopy(page, text, typed);

  // "+" says it wasn't found, and doesn't move to another list by itself.
  await shoppingAddButton(plus).click();
  await expect(plus.getByText(text.notFound).first()).toBeVisible();
  await quietNetwork(plus);
  await expect(plus.getByLabel(text.list, { exact: true }).locator("option:checked")).toHaveText(
    text.pharmacy,
  );
  await expect(shoppingField(plus)).toHaveValue(typed);
  expect(await tripItemsOf(list.tripId)).toEqual([]);
});

test("014 AC-3.6 text stays when a live update says the quick list was deleted", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = textOf(testInfo);
  const { house } = await shoppingHouse(newcomer, outsider, testInfo);
  const quick = await addQuickListTo(house.houseId);
  const joined = firstJoin(page, house.houseId);
  await open(page, newcomer, `/shopping/lists/${quick.listId}`);
  expect(await joined).toBe("ok");
  // The refresh that joining brings is done: a later change can only come live.
  await quietNetwork(page);
  await shoppingField(page).fill(`${text.milk}\n${text.rice}`);
  await deleteElsewhere(page, quick.listId, text);
  await expect(page.getByText(text.deletedHere)).toBeVisible();
  await expectToCopy(page, text, `${text.milk}\n${text.rice}`);
});

test("014 SC-002 thirty pasted items show within 2 seconds", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = textOf(testInfo);
  const { list } = await shoppingHouse(newcomer, outsider, testInfo);
  await open(page, newcomer, `/shopping/lists/${list.listId}`);
  const names = Array.from({ length: 30 }, (_, index) => `${text.rice} ${index + 1}x`);
  await paste(page, names.join("\n"));
  await expect(shoppingAddButton(page)).toHaveText(text.addItems(30));
  await shoppingAddButton(page).click();
  await expect(group(page, text.other).getByRole("listitem")).toHaveCount(30, { timeout: 2_000 });
});
