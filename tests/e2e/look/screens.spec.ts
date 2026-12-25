import type { Page, TestInfo } from "@playwright/test";

import { CURRENT_DESIGN, DESIGN_COOKIE } from "../../../src/lib/design-cookie";
import { lookBackgrounds } from "../../../src/ui/theme";
import {
  addBillTo,
  addBudgetTo,
  addDefaultCategories,
  addDocumentTo,
  addEventTo,
  addExpenseTo,
  addKidTo,
  addShoppingTo,
  addTagTo,
  addTaskTo,
  expect,
  houseOfTwo,
  moneyRecordsOf,
  seedMoneyIn,
  test,
  type E2eNewcomer,
} from "../fixtures";
import { designOf, hydrated, isHebrew, rgb, signInTo } from "../helpers";
import { addMonths, thisMonth } from "../money-dates";

// Spec 012, T010: settings, members, profile, guided setup and the forms in
// the new look. What they do is their own specs' tests, which run in both
// designs; these check how they're drawn.

// Each opens some forty screens, which takes a phone longer than the usual 30 seconds.
test.describe.configure({ timeout: 120_000 });

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");

/**
 * A house with something of everything, and the addresses of its screens.
 * T014 adds the ones that aren't here yet.
 */
async function houseWithScreens(newcomer: E2eNewcomer, outsider: E2eNewcomer, testInfo: TestInfo) {
  const house = await houseOfTwo("Look screens house", newcomer, outsider, languageOf(testInfo));
  const { houseId, adminId, adultId } = house;
  await addDefaultCategories(houseId);
  await seedMoneyIn(house);
  const records = await moneyRecordsOf(houseId);
  const month = addMonths(thisMonth(), 1);
  const kid = await addKidTo(houseId, "Noa");
  const expense = await addExpenseTo(houseId, {
    amount: 12000,
    category: "food_out",
    paidOn: `${thisMonth()}-01`,
    paidBy: adminId,
  });
  await addBudgetTo(houseId, "food_out", 15000, thisMonth());
  const tag = await addTagTo(houseId, "Holiday", [expense]);
  const bill = await addBillTo(houseId, {
    name: "Water",
    amount: 9000,
    category: "bills",
    payerId: adminId,
    frequency: "monthly",
    firstDueOn: `${month}-10`,
    isFixed: false,
  });
  const task = await addTaskTo(houseId, {
    title: "Fix the tap",
    status: "accepted",
    assigneeId: adminId,
  });
  const event = await addEventTo(houseId, { title: "Dinner", startOn: `${month}-12` });
  const document = await addDocumentTo(houseId, {
    name: "Car insurance",
    type: "insurance",
    expiresOn: `${addMonths(thisMonth(), 6)}-01`,
  });
  const { listId } = await addShoppingTo(houseId, {
    items: [{ name: "Milk", group: "dairy", checkedBy: adminId }],
    goingBy: adminId,
  });
  const addresses = [
    "/settings/house",
    "/settings/house/notifications",
    "/members",
    "/members/kids/new",
    `/members/${kid}`,
    `/members/${adultId}`,
    "/profile",
    "/profile/notifications",
    "/money/settings",
    "/money/settings/budgets",
    "/money/settings/categories",
    `/money/settings/categories/${records.category}`,
    "/money/settings/stores",
    "/money/settings/deleted",
    "/money/tags",
    `/money/tags/${tag}`,
    "/money/bills/new",
    `/money/bills/${bill}`,
    `/money/bills/${bill}/${month}`,
    "/money/income/new",
    `/money/income/entries/${records.entry}`,
    `/money/income/recurring/${records.recurring}`,
    `/money/refunds/${records.refund}`,
    "/money/expenses/new",
    `/money/expenses/${expense}/refund`,
    "/tasks/new",
    `/tasks/${task}/edit`,
    "/events/new",
    `/events/${event}/edit`,
    "/documents/new",
    `/documents/${document}/edit`,
    "/shopping/lists/new",
    "/shopping/quick/new",
    "/shopping/add",
    `/shopping/lists/${listId}/finish`,
    "/setup/you",
    "/setup/members",
    "/setup/money",
    "/setup/shopping",
    "/setup/notifications",
  ];
  return { ...house, kid, bill, addresses };
}

/** Opens an address and makes sure it's that screen, not an error or another one. */
async function open(page: Page, address: string) {
  const response = await page.goto(address);
  expect(response?.status(), address).toBe(200);
  expect(new URL(page.url()).pathname, address).toBe(address);
  await expect(page.locator("main :is(button, a, input):visible").first(), address).toBeVisible();
}

test("012 AC-1.1 the signed-in screens use the look's colours, typeface and cards", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  test.skip(designOf(testInfo) === "current", "Today's design is spec 001's own.");
  const { addresses } = await houseWithScreens(newcomer, outsider, testInfo);
  await signInTo(page, newcomer, "/");
  await page.emulateMedia({ colorScheme: "light" });
  let cards = 0;
  for (const address of addresses) {
    await open(page, address);
    await expect(page.locator("html")).toHaveAttribute("data-look", "ocean");
    const drawn = await page.evaluate(() => {
      const body = getComputedStyle(document.body);
      const sees = (element: Element) => element.getClientRects().length > 0;
      const style = (element: Element) => getComputedStyle(element);
      return {
        background: body.backgroundColor,
        font: body.fontFamily,
        cards: [...document.querySelectorAll('main [data-slot="card"]')]
          .filter(sees)
          .map((card) => ({
            fill: style(card).backgroundColor,
            corner: parseFloat(style(card).borderStartStartRadius),
            line: style(card).borderTopColor,
            width: parseFloat(style(card).borderTopWidth),
          })),
        // Rows are separated by space, never by a line.
        lines: [...document.querySelectorAll("main li")].filter((row) => {
          const { borderTopWidth, borderBottomWidth, borderTopColor } = style(row);
          return (
            (parseFloat(borderTopWidth) > 0 || parseFloat(borderBottomWidth) > 0) &&
            borderTopColor !== "rgba(0, 0, 0, 0)"
          );
        }).length,
        sideways: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    expect(drawn.background, address).toBe(rgb(lookBackgrounds.ocean.light));
    expect(drawn.font, address).toMatch(/^["']?Google Sans/);
    for (const card of drawn.cards) {
      expect(card.fill, address).toBe("rgb(255, 255, 255)");
      expect(card.corner, address).toBe(28);
      expect(card.width === 0 || card.line === "rgba(0, 0, 0, 0)", address).toBe(true);
    }
    expect(drawn.lines, address).toBe(0);
    expect(drawn.sideways, address).toBeLessThanOrEqual(0);
    cards += drawn.cards.length;
  }
  expect(cards).toBeGreaterThan(20);
});

test("012 AC-4.1 no card or form on these screens has two solid buttons", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  test.skip(designOf(testInfo) === "current", "The rule is the new look's.");
  const { addresses } = await houseWithScreens(newcomer, outsider, testInfo);
  await signInTo(page, newcomer, "/");
  let solid = 0;
  let red = 0;
  for (const address of addresses) {
    await open(page, address);
    const buttons = await page.evaluate(() => {
      const count = (inside: Element, variant: string) =>
        [...inside.querySelectorAll(`[data-variant="${variant}"]`)].filter(
          (button) => button.getClientRects().length > 0,
        ).length;
      return {
        most: Math.max(
          0,
          ...[...document.querySelectorAll('main form, main [data-slot="card"]')].map((each) =>
            count(each, "default"),
          ),
        ),
        solid: count(document.querySelector("main")!, "default"),
        red: count(document.querySelector("main")!, "destructive"),
      };
    });
    expect(buttons.most, address).toBeLessThanOrEqual(1);
    solid += buttons.solid;
    red += buttons.red;
  }
  // The rule isn't kept by having no buttons, and deleting is still red.
  expect(solid).toBeGreaterThan(15);
  expect(red).toBeGreaterThan(3);
});

test("012 AC-4.2 settings and members rows keep every fact", async ({
  page,
  context,
  newcomer,
  outsider,
  baseURL,
}, testInfo) => {
  test.skip(designOf(testInfo) === "current", "It compares the new look with today's design.");
  const house = await houseWithScreens(newcomer, outsider, testInfo);
  await signInTo(page, newcomer, "/profile/notifications");
  // A quiet period, so that list has a row too.
  await hydrated(page);
  await page
    .getByRole("button", {
      name: languageOf(testInfo) === "he" ? "הוספת שעות שקטות" : "Add quiet hours",
    })
    .click();
  await expect(page.getByTestId("quiet-period")).toHaveCount(1);
  /** What each row says and offers, in order. */
  const rows = async (address: string) => {
    await open(page, address);
    return page
      .locator("main li")
      .filter({ visible: true })
      .evaluateAll((all) =>
        all.map((row) => ({
          text: (row as HTMLElement).innerText.replace(/\s+/g, " ").trim(),
          actions: [...row.querySelectorAll("a, button, input")].map(
            (each) => each.getAttribute("aria-label") ?? each.textContent,
          ),
        })),
      );
  };
  const lists = [
    "/members",
    "/money/settings/categories",
    "/money/settings/budgets",
    "/money/tags",
    `/money/bills/${house.bill}`,
    "/profile/notifications",
  ];
  const inLook = [];
  for (const address of lists) {
    const seen = await rows(address);
    expect(seen.length, address).toBeGreaterThan(0);
    inLook.push(seen);
  }
  // Everyone in the house, and the space between two of them.
  const members = inLook[0]!.map((row) => row.text).join("\n");
  expect(inLook[0]).toHaveLength(4);
  for (const name of [house.adminName, house.adultName, "Noa", "Kid"]) {
    expect(members).toContain(name.split(" ")[0]!);
  }
  await open(page, "/members");
  const gap = await page.getByTestId("member-row").evaluateAll((all) => {
    const [first, second] = all.map((row) => row.getBoundingClientRect());
    return Math.round(second!.top - first!.bottom);
  });
  expect(gap).toBe(12);

  await context.addCookies([{ name: DESIGN_COOKIE, value: CURRENT_DESIGN, url: baseURL! }]);
  for (const [index, address] of lists.entries()) {
    expect(inLook[index], address).toEqual(await rows(address));
  }
});
