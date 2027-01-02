import type { Page, TestInfo } from "@playwright/test";

import {
  addDefaultCategories,
  addShoppingTo,
  expect,
  houseOfTwo,
  test,
  tripItemsOf,
  type E2eNewcomer,
} from "./fixtures";
import { hydrated, isHebrew, signInTo } from "./helpers";

// Spec 016: House settings → Assistant and Profile → Telegram, with the fake
// Telegram and the fake AI (scripts/fake-telegram.ts) in place of the real
// ones. Every test's people have Telegram accounts of their own, since the four
// projects share the fakes.

const TEXT = {
  he: {
    settings: "הגדרות העוזרת",
    before: "לפני שמפעילים",
    provider: /שירות בינה מלאכותית של Fake AI/,
    people: /אנשים ב־Fake AI עשויים לקרוא/,
    isOn: "העוזרת פועלת בבית הזה.",
    isOff: "העוזרת כבויה בבית הזה.",
    turnOn: "הפעלה",
    turnOff: "כיבוי",
    adminOnly: "רק מנהלי הבית יכולים להפעיל או לכבות.",
    telegram: "הגדרות טלגרם",
    houseOff: /העוזרת כבויה בבית שלכם/,
    connect: "חיבור טלגרם",
    linked: /^מחובר: @/,
    tapped: "לחצתי על Start",
    qr: "קוד שפותח את הבוט של הומי בטלגרם",
    disconnect: "ניתוק טלגרם",
    confirm: "ניתוק",
    hello: "Telegram house",
    undo: "ביטול",
    undone: "בוטל",
    how: "איך מתחברים",
    processors: /קורא כל הודעה ששולחים לבוט/,
  },
  en: {
    settings: "Assistant settings",
    before: "Before you turn it on",
    provider: /AI service by Fake AI/,
    people: /People at Fake AI may read/,
    isOn: "The assistant is on for this house.",
    isOff: "The assistant is off for this house.",
    turnOn: "Turn on",
    turnOff: "Turn off",
    adminOnly: "Only an admin can turn it on or off.",
    telegram: "Telegram settings",
    houseOff: /The assistant is off for your house/,
    connect: "Connect Telegram",
    linked: /^Connected: @/,
    tapped: "I tapped Start",
    qr: "Code that opens the Homi bot in Telegram",
    disconnect: "Disconnect Telegram",
    confirm: "Disconnect",
    hello: "Telegram house",
    undo: "Undo",
    undone: "Undone",
    how: "",
    processors: /reads each message you send the bot/,
  },
};
const SETTINGS = "/settings/house/assistant";
const TELEGRAM = "/profile/telegram";
/** Where playwright.config.ts starts the fake Telegram. */
const FAKE_TELEGRAM = "http://127.0.0.1:3103";

const textOf = (testInfo: TestInfo) => TEXT[isHebrew(testInfo.project.use.locale) ? "he" : "en"];

function house(testInfo: TestInfo, admin: E2eNewcomer, adult: E2eNewcomer) {
  const language = isHebrew(testInfo.project.use.locale) ? "he" : "en";
  return houseOfTwo("Telegram house", admin, adult, language);
}

type Person = { id: number; name: string; username: string };
type Chat = { status: number; messages: { text: string; buttons: { text: string }[] }[] };

const someone = (): Person => {
  const id = Math.floor(Math.random() * 2 ** 40) + 1;
  return { id, name: "Someone", username: `someone_${id}` };
};
/** What a person writes or presses in Telegram, and the chat after it. */
async function inTelegram(page: Page, person: Person, did: { text: string } | { button: string }) {
  const answer = await page.request.post(
    `${FAKE_TELEGRAM}/test/${"text" in did ? "write" : "press"}`,
    { data: { person, ...did } },
  );
  const chat = (await answer.json()) as Chat;
  expect(chat.status).toBe(200);
  return chat.messages.at(-1)!;
}

async function turnOn(page: Page, text: (typeof TEXT)["he"]) {
  await page.getByRole("button", { name: text.turnOn }).click();
  await expect(page.getByText(text.isOn)).toBeVisible();
}
const fits = async (page: Page) => {
  await page.setViewportSize({ width: 360, height: 740 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
};

test("016 AC-1.1 an admin reads what is sent to whom, and only then turns it on", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = textOf(testInfo);
  await house(testInfo, newcomer, outsider);
  await signInTo(page, newcomer, "/settings/house");
  await page.getByRole("link", { name: text.settings }).click();
  await page.waitForURL(`**${SETTINGS}`);
  await expect(page.getByRole("heading", { name: text.before })).toBeVisible();
  await expect(page.getByText(text.provider)).toBeVisible();
  await expect(page.getByText(text.people)).toBeVisible();
  await expect(page.getByText(text.isOff)).toBeVisible();
  await turnOn(page, text);
  await page.reload();
  await expect(page.getByText(text.isOn)).toBeVisible();
  await page.getByRole("button", { name: text.turnOff }).click();
  await expect(page.getByText(text.isOff)).toBeVisible();
  await fits(page);
});

test("016 AC-1.2 an adult who isn't an admin reads it and has no button; 016 AC-1.3 nor a way to connect while it's off", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = textOf(testInfo);
  await house(testInfo, newcomer, outsider);
  await signInTo(page, outsider, SETTINGS);
  await expect(page.getByText(text.isOff)).toBeVisible();
  await expect(page.getByText(text.adminOnly)).toBeVisible();
  await expect(page.getByRole("button", { name: text.turnOn })).toHaveCount(0);

  await page.goto("/profile");
  await page.getByRole("link", { name: text.telegram }).click();
  await page.waitForURL(`**${TELEGRAM}`);
  await expect(page.getByText(text.houseOff)).toBeVisible();
  await expect(page.getByRole("button", { name: text.connect })).toHaveCount(0);
});

test("016 AC-1.4 on a phone Connect opens the bot, Start connects, and a message adds to the list; 016 AC-4.1 Undo takes it back", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = textOf(testInfo);
  const home = await house(testInfo, newcomer, outsider);
  await addDefaultCategories(home.houseId);
  const { tripId } = await addShoppingTo(home.houseId, {});
  await signInTo(page, newcomer, SETTINGS);
  await turnOn(page, text);

  // Telegram itself, in the browser's place.
  await page.route("https://t.me/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<h1>Telegram</h1>" }),
  );
  await page.goto(TELEGRAM);
  await hydrated(page);
  await page.getByRole("button", { name: text.connect }).click();
  await page.waitForURL("https://t.me/**");
  const opened = new URL(page.url());
  expect(opened.pathname).toBe("/homi_fake_bot");
  const person = someone();
  const hello = await inTelegram(page, person, {
    text: `/start ${opened.searchParams.get("start")}`,
  });
  expect(hello.text).toContain(text.hello);

  await page.goto(TELEGRAM);
  await expect(page.getByText(text.linked)).toBeVisible();
  await expect(page.getByText(text.linked)).toContainText(person.username);
  await fits(page);

  // From here on through the app's own webhook, as Telegram would call it.
  const added = await inTelegram(page, person, { text: "milk, 2 breads and eggs" });
  expect(added.buttons[0]!.text).toBe(text.undo);
  expect((await tripItemsOf(tripId)).map(({ name }) => name).sort()).toEqual([
    "breads",
    "eggs",
    "milk",
  ]);
  const undone = await inTelegram(page, person, { button: text.undo });
  expect(undone.text).toContain(text.undone);
  expect(await tripItemsOf(tripId)).toEqual([]);

  // 016 AC-1.6: Disconnect, after a confirmation.
  await page.goto(TELEGRAM);
  await hydrated(page);
  await page.getByRole("button", { name: text.disconnect }).click();
  await page.getByRole("button", { name: text.confirm, exact: true }).click();
  await expect(page.getByText(text.linked)).toHaveCount(0);
  await expect(page.getByRole("button", { name: text.connect })).toBeVisible();
  await inTelegram(page, person, { text: "milk, 2 breads and eggs" });
  expect(await tripItemsOf(tripId)).toEqual([]);
});

test("016 AC-1.4 on a computer Connect shows a code to scan, and the screen finds the connection", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = textOf(testInfo);
  await house(testInfo, newcomer, outsider);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signInTo(page, newcomer, SETTINGS);
  await turnOn(page, text);
  await page.goto(TELEGRAM);
  await hydrated(page);
  await page.getByRole("button", { name: text.connect }).click();
  await expect(page.getByRole("img", { name: text.qr })).toBeVisible();
  const link = await page
    .locator('a[href^="https://t.me/homi_fake_bot?start="]')
    .getAttribute("href");
  await inTelegram(page, someone(), {
    text: `/start ${new URL(link!).searchParams.get("start")}`,
  });
  await page.getByRole("button", { name: text.tapped }).click();
  await expect(page.getByText(text.linked)).toBeVisible();
  await expect(page.getByRole("img", { name: text.qr })).toHaveCount(0);
});

test("016 AC-5.3 the webhook refuses a call without Telegram's secret, signed in or not", async ({
  page,
  member,
}) => {
  await signInTo(page, member, "/profile");
  for (const headers of [undefined, { "X-Telegram-Bot-Api-Secret-Token": "wrong" }]) {
    const answer = await page.request.post("/api/telegram", { headers, data: { update_id: 1 } });
    expect(answer.status()).toBe(401);
  }
  expect((await page.request.get("/api/telegram")).status()).toBe(405);
});

test("016 FR-013 the privacy page names Telegram and the AI service from the settings", async ({
  page,
  member,
}, testInfo) => {
  await signInTo(page, member, "/privacy");
  await expect(page.getByText(/^Fake AI,/)).toContainText(textOf(testInfo).processors);
});
