import {
  errors,
  expect,
  type BrowserContext,
  type Locator,
  type Page,
  type TestInfo,
} from "@playwright/test";

import { DESIGN_COOKIE } from "../../src/lib/design-cookie";
import { defaultLook } from "../../src/ui/looks";
import { lookBackgrounds, themeBackgrounds } from "../../src/ui/theme";

/** The seeded test logins' password (npm run setup:local; CI generates one). */
export function testPassword(): string {
  const password = process.env.TEST_USER_PASSWORD;
  if (!password) throw new Error("TEST_USER_PASSWORD isn't set: run npm run setup:local first.");
  return password;
}

export function isHebrew(locale: string | undefined): boolean {
  return locale !== "en-US";
}

/**
 * Which design a project runs in (playwright.config.ts, spec 012 research R3):
 * the new look, or today's design through its cookie.
 */
export function designOf(testInfo: TestInfo): "look" | "current" {
  const { storageState } = testInfo.project.use;
  const cookies = typeof storageState === "object" ? storageState.cookies : [];
  return cookies.some((cookie) => cookie.name === DESIGN_COOKIE) ? "current" : "look";
}

/** "#edf3f5" as the browser reports it: "rgb(237, 243, 245)". */
export function rgb(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));
  return `rgb(${r}, ${g}, ${b})`;
}

/** The page background in light and dark, in the design this project runs in. */
export function pageBackgrounds(testInfo: TestInfo): { light: string; dark: string } {
  return designOf(testInfo) === "look" ? lookBackgrounds[defaultLook] : themeBackgrounds;
}

/** Signs out by clearing the cookies, but stays in the project's design. */
export async function clearCookiesKeepingDesign(context: BrowserContext): Promise<void> {
  await context.clearCookies({ name: new RegExp(`^(?!${DESIGN_COOKIE}$)`) });
}

/**
 * Signs in through the sign-in screen's test form, from wherever the page is.
 * The sign-in screen is always in Hebrew, whatever the browser's language.
 */
export async function signInWithForm(
  page: Page,
  email: string,
  password: string = testPassword(),
): Promise<void> {
  await expect(page).toHaveURL(/\/sign-in/);
  await page.getByLabel("אימייל").fill(email);
  await page.getByLabel("סיסמה").fill(password);
  await page.getByRole("button", { name: "כניסה", exact: true }).click();
  // Signed in once the browser has moved on from the sign-in page.
  await page.waitForURL((url) => url.pathname !== "/sign-in");
}

/**
 * Signs a throwaway member in (tests/e2e/fixtures.ts), then opens `path`.
 * Pages then show the member's language, which the fixture sets from the
 * project (he-IL or en-US): the way to see English, since signed-out pages
 * are always Hebrew.
 */
export async function openAsMember(
  page: Page,
  member: { email: string; password: string },
  path: string,
) {
  await page.goto("/sign-in");
  await signInWithForm(page, member.email, member.password);
  return page.goto(path);
}

/**
 * Signs a login in through the sign-in screen, going straight on to `path`
 * (the sign-in screen's `next`), and waits until the page it lands on is
 * `landsOn` (by default `path`). Unlike openAsMember, it never starts a page
 * load while a redirect is still under way: someone without a house is sent
 * on from "/" to /no-house, and Safari lets that second hop cancel a page load
 * started too early (spec 002, T010).
 */
export async function signInTo(
  page: Page,
  login: { email: string; password: string },
  path: string,
  landsOn: string = path,
): Promise<void> {
  await page.goto(`/sign-in?next=${encodeURIComponent(path)}`);
  await signInWithForm(page, login.email, login.password);
  await page.waitForURL((url) => url.pathname === landsOn);
}

/**
 * Collects every Content Security Policy violation on the page: the browser's
 * own report event and its console message ("Refused to …"), so a blocked
 * script or style can't slip by unnoticed.
 */
export function watchCspViolations(page: Page): string[] {
  const violations: string[] = [];
  page.on("console", (message) => {
    if (/Content Security Policy|Refused to/i.test(message.text())) violations.push(message.text());
  });
  void page.exposeFunction("__reportCspViolation", (text: string) => violations.push(text));
  void page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) => {
      const report = (window as unknown as { __reportCspViolation: (text: string) => void })
        .__reportCspViolation;
      void report(`${event.violatedDirective}: ${event.blockedURI}`);
    });
  });
  return violations;
}

/**
 * A photo-like picture made in the browser, as PNG: a colour gradient with
 * a little grain, like a camera's, so the PNG is well over 300 KB.
 */
export async function bigPicture(page: Page, width: number, height: number): Promise<Buffer> {
  const base64 = await page.evaluate(
    ([w, h]) => {
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const context = canvas.getContext("2d")!;
      const pixels = context.createImageData(w, h);
      for (let i = 0; i < pixels.data.length; i += 1) {
        const pixel = i / 4;
        const x = pixel % w;
        const y = Math.floor(pixel / w);
        const channel = i % 4;
        const base = channel === 0 ? (x / w) * 255 : channel === 1 ? (y / h) * 255 : 128;
        pixels.data[i] = channel === 3 ? 255 : base + Math.random() * 16 - 8;
      }
      context.putImageData(pixels, 0, 0);
      return canvas.toDataURL("image/png").split(",")[1]!;
    },
    [width, height] as const,
  );
  return Buffer.from(base64, "base64");
}

/** How long to wait for a quiet network before going on without it. */
const QUIET_WITHIN_MS = 3_000;

/**
 * Waits until the page's scripts run, so a tap or a choice isn't lost before
 * React takes over the page (hydration): React has marked every control on it
 * as its own (never the hidden fields it adds to forms). Then waits for a quiet
 * network.
 */
export async function hydrated(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const has = (node: Node, mark: string) => Object.keys(node).some((key) => key.startsWith(mark));
    return (
      document.readyState === "complete" &&
      has(document, "__reactContainer$") &&
      [
        ...document.querySelectorAll("a[href], button, input:not([type=hidden]), select, textarea"),
      ].every((control) => has(control, "__reactProps$"))
    );
  });
  await quietNetwork(page);
}

/**
 * Waits until the page has asked for nothing for half a second, for 3 seconds
 * at most. Never a test's only sign that something happened: in Safari's
 * engine, Playwright sometimes never reports a quiet network, though the page
 * is ready and every request has finished (6 of 89 openings of the gallery).
 */
export async function quietNetwork(page: Page): Promise<void> {
  try {
    await page.waitForLoadState("networkidle", { timeout: QUIET_WITHIN_MS });
  } catch (error) {
    if (!(error instanceof errors.TimeoutError)) throw error;
  }
}

/** Whether the page is computer-sized (1024 px and up), where the sidebar replaces the drawer (spec 006). */
export function isWide(page: Page): boolean {
  return (page.viewportSize()?.width ?? 0) >= 1024;
}

/**
 * The app's navigation (spec 006): the sidebar on a computer, or the drawer
 * on a phone, opened from the menu button. Returns it, to find items in.
 */
export async function openNavigation(page: Page): Promise<Locator> {
  if (isWide(page)) {
    const sidebar = page.getByTestId("side-nav");
    await expect(sidebar).toBeVisible();
    return sidebar;
  }
  await page.getByRole("button", { name: /^(תפריט|Menu)$/ }).click();
  const drawer = page.getByTestId("nav-drawer");
  await expect(drawer).toBeVisible();
  return drawer;
}

/** Opens a screen from the navigation by its item's name, at either width. */
export async function goTo(page: Page, item: string): Promise<void> {
  const navigation = await openNavigation(page);
  await navigation.getByRole("link", { name: item, exact: true }).click();
}

/** Signs out from the navigation, at either width. */
export async function signOutFromNavigation(page: Page): Promise<void> {
  const navigation = await openNavigation(page);
  await navigation.getByRole("button", { name: /^(יציאה|Sign out)$/ }).click();
}

/** The quick-add kinds' names in the "+" menu, in both languages. */
const QUICK_ADD_KINDS = {
  expense: /^(הוצאה|Expense)$/,
  task: /^(משימה|Task)$/,
  event: /^(אירוע|Event)$/,
  shopping: /^(פריט לקנייה|Shopping item)$/,
};

/**
 * "+" and then a kind (spec 006, AC-1.6). With money and shopping both on (as
 * locally and on previews), "+" opens a menu of the two kinds (spec 005,
 * T010); the floating "+" on phones, the sidebar's on computers.
 */
export async function quickAdd(page: Page, kind: keyof typeof QUICK_ADD_KINDS): Promise<void> {
  await page.getByTestId(isWide(page) ? "quick-add-labelled" : "quick-add-floating").click();
  await page.getByRole("menuitem", { name: QUICK_ADD_KINDS[kind] }).click();
}

/**
 * Spec 005 (T009): resolves with the answer to the page's first join of the house's channel:
 * "ok", or "error" when it was refused (for example, sent before the sign-in
 * token reached Realtime).
 */
export function firstJoin(page: Page, houseId: string): Promise<string> {
  return new Promise((resolve) => {
    page.on("websocket", (socket) => {
      socket.on("framereceived", ({ payload }) => {
        const text = typeof payload === "string" ? payload : payload.toString();
        if (!text.includes(`"realtime:shopping:${houseId}"`) || !text.includes('"phx_reply"')) {
          return;
        }
        const status = /"status":"(\w+)"/.exec(text)?.[1];
        if (status) resolve(status);
      });
    });
  });
}

/**
 * Opens an address right after a save. The save's own refresh can still be on
 * its way (WebKit is slower to finish it) and interrupt the new page; then it
 * opens the address again, as a person would.
 */
export async function openAfterSave(page: Page, path: string): Promise<void> {
  await gotoPastRefreshes(page, () => page.goto(path));
}

/**
 * Runs a navigation, and runs it again if the app's own refresh interrupted
 * it. A screen can redraw a few times in a row (a shopping screen's live
 * channel joining, then a change arriving), so it waits for the page to
 * settle between tries, and gives up after four.
 */
export async function gotoPastRefreshes<T>(page: Page, go: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await go();
    } catch (error) {
      if (attempt === 4 || !String(error).includes("is interrupted by another navigation")) {
        throw error;
      }
      await quietNetwork(page).catch(() => undefined);
    }
  }
}

/**
 * Waits until no toast is showing. On a small phone a toast covers the bottom
 * of the screen for a few seconds (5, or 8 with Undo), and a tap there
 * lands on the toast.
 */
export async function toastsGone(page: Page): Promise<void> {
  // A pointer resting on a toast keeps it open: move it out of the way first.
  await page.mouse.move(0, 0);
  await expect(
    page.getByRole("region", { name: /התראות|Notifications/ }).getByRole("listitem"),
  ).toHaveCount(0, { timeout: 15_000 });
}

/** Shopping's add field (spec 014): a text box, one item per line. */
export const shoppingField = (page: Page): Locator =>
  page.getByRole("textbox", { name: /^(Add an item|הוספת פריט)$/ });

/** The button under it, once something is typed: "Add 1 item", "Add 6 items". */
export const shoppingAddButton = (page: Page): Locator =>
  page.getByRole("button", { name: /^(Add \d+ items?|הוספת (פריט אחד|\d+ פריטים))$/ });

/** Types these lines into the add field and taps Add. */
export async function addToShopping(page: Page, lines: string): Promise<void> {
  await shoppingField(page).fill(lines);
  await shoppingAddButton(page).click();
}
