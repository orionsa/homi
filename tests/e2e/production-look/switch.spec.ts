import type { Page } from "@playwright/test";
import postgres from "postgres";

import { lookBackgrounds } from "../../../src/ui/theme";
import { decorateHouse, expect, houseOfTwo, setLookOf, test, type E2eNewcomer } from "../fixtures";
import { rgb } from "../helpers";
import { signInMember } from "../production/sign-in-member";

// Spec 012, T014: turning the `look` release switch on and off, on the
// production-mode copy. Every production test reads the same switches, so this
// is a Playwright project of its own ("production-look"), which starts when
// the others are done; its tests run one at a time and always leave it off.

test.describe.configure({ mode: "serial" });

async function turnLook(on: boolean): Promise<void> {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  try {
    const changed = await sql`
      update platform.release_switches set enabled_in_production = ${on}
      where feature = 'look' returning feature`;
    expect(changed).toHaveLength(1);
  } finally {
    await sql.end();
  }
}

test.beforeAll(() => turnLook(false));
test.afterAll(() => turnLook(false));

const VISITOR_SCREENS = ["/", "/sign-in", "/privacy", "/terms"];
const MEMBER_SCREENS = ["/", "/profile", "/profile/notifications"];

/** Today's design, in this accent colour, with nothing of the new look. */
async function expectToday(page: Page, address: string, palette: string) {
  expect((await page.goto(address))?.status(), address).toBe(200);
  const html = page.locator("html");
  await expect(html, address).toHaveAttribute("data-palette", palette);
  await expect(html, address).not.toHaveAttribute("data-look");
  await expect(page.locator("body"), address).toHaveCSS("font-family", /^["']?Noto Sans/);
  await expect(page.getByTestId("summary-card"), address).toHaveCount(0);
}

/** The new look, with nothing of today's design. */
async function expectLook(page: Page, address: string, look: "ocean" | "night") {
  expect((await page.goto(address))?.status(), address).toBe(200);
  const html = page.locator("html");
  await expect(html, address).toHaveAttribute("data-look", look);
  await expect(html, address).not.toHaveAttribute("data-palette");
  const body = page.locator("body");
  await expect(body, address).toHaveCSS("font-family", /^["']?Google Sans/);
  await expect(body, address).toHaveCSS("background-color", rgb(lookBackgrounds[look].light));
}

/** The colour an installed app opens with. */
const manifestColour = async (page: Page) =>
  ((await (await page.request.get("/manifest.webmanifest")).json()) as { background_color: string })
    .background_color;

/** Signs in as the admin of a house that chose Night blue and has the rose accent colour. */
async function signInToNightHouse(
  page: Page,
  baseURL: string,
  newcomer: E2eNewcomer,
  outsider: E2eNewcomer,
) {
  const { houseId } = await houseOfTwo("Switch house", newcomer, outsider, "he");
  await decorateHouse(houseId, "🏡");
  await setLookOf(houseId, "night", "rose");
  await signInMember(page.context(), newcomer, baseURL);
}

test("012 AC-6.1 with look off, today's design and the house's accent colour, signed in and signed out", async ({
  page,
  newcomer,
  outsider,
  baseURL,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  for (const address of VISITOR_SCREENS) await expectToday(page, address, "teal");
  expect(await manifestColour(page)).toBe("#ffffff");
  await signInToNightHouse(page, baseURL!, newcomer, outsider);
  for (const address of MEMBER_SCREENS) await expectToday(page, address, "rose");
});

test("012 AC-6.2 turned on, the next screen is in the new look, visitors' too; 012 AC-1.6 those are in Ocean", async ({
  page,
  newcomer,
  outsider,
  baseURL,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await expectToday(page, "/", "teal");
  await turnLook(true);
  for (const address of VISITOR_SCREENS) await expectLook(page, address, "ocean");
  expect(await manifestColour(page)).toBe(lookBackgrounds.ocean.light);
  await signInToNightHouse(page, baseURL!, newcomer, outsider);
  for (const address of MEMBER_SCREENS) await expectLook(page, address, "night");
});

test("012 AC-6.3 turned off again, today's design is back with the accent colour", async ({
  page,
  newcomer,
  outsider,
  baseURL,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await turnLook(true);
  await signInToNightHouse(page, baseURL!, newcomer, outsider);
  await expectLook(page, "/", "night");
  await turnLook(false);
  for (const address of MEMBER_SCREENS) await expectToday(page, address, "rose");
  await page.context().clearCookies();
  for (const address of VISITOR_SCREENS) await expectToday(page, address, "teal");
});
