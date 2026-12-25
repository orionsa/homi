import type { TestInfo } from "@playwright/test";

import { CURRENT_DESIGN, DESIGN_COOKIE } from "../../../src/lib/design-cookie";
import { expect, test } from "../fixtures";
import { designOf, hydrated, isHebrew, signInTo } from "../helpers";
import { houseWithScreens, open } from "./addresses";

// Spec 012, T010: the rows of settings and members in the new look. How every
// screen is drawn is every-screen.spec.ts; what they do is their own specs'
// tests, which run in both designs.

// It opens a dozen screens, which takes a phone longer than the usual 30 seconds.
test.describe.configure({ timeout: 120_000 });

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");

test("012 AC-4.2 settings and members rows keep every fact", async ({
  page,
  context,
  newcomer,
  outsider,
  baseURL,
}, testInfo) => {
  test.skip(designOf(testInfo) === "current", "It compares the new look with today's design.");
  const house = await houseWithScreens(newcomer, outsider, languageOf(testInfo));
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
