import postgres from "postgres";

import { expect, test, type E2eMember } from "../fixtures";
import { SEED_HOUSES } from "../../../scripts/seed.ts";
import { goTo, isHebrew, isWide, openNavigation, signInWithForm } from "../helpers";
import { addNotificationTo } from "../notifications-browser";

// Spec 006, T003: the frame around every members' screen, at phone and
// computer size (research R11). Each test signs in a throwaway member of
// Test House A in the project's language.

type Words = ReturnType<typeof wordsFor>;

function wordsFor(hebrew: boolean) {
  return hebrew
    ? {
        menu: "תפריט",
        navigation: "ניווט ראשי",
        close: "סגירה",
        back: "חזרה",
        today: "היום",
        tasks: "משימות",
        money: "כסף",
        shopping: "קניות",
        events: "אירועים",
        documents: "מסמכים",
        add: "הוספה",
        houseSettings: "הגדרות הבית",
        members: "בני הבית",
        profile: "פרופיל",
        signOut: "יציאה",
        addKid: "הוספת ילד/ה",
        name: "השם שלך",
      }
    : {
        menu: "Menu",
        navigation: "Main navigation",
        close: "Close",
        back: "Back",
        today: "Today",
        tasks: "Tasks",
        money: "Money",
        shopping: "Shopping",
        events: "Events",
        documents: "Documents",
        add: "Add",
        houseSettings: "House settings",
        members: "Members",
        profile: "Profile",
        signOut: "Sign out",
        addKid: "Add a kid",
        name: "Your name",
      };
}

/** The main screens of each item, and their titles. */
function mainScreens(words: Words) {
  return [
    { path: "/", title: words.today, item: words.today },
    { path: "/members", title: words.members, item: words.members },
    { path: "/profile", title: words.profile, item: words.profile },
    { path: "/settings/house", title: words.houseSettings, item: words.houseSettings },
  ];
}

async function signIn(page: import("@playwright/test").Page, member: E2eMember, path = "/") {
  await page.goto(`/sign-in?next=${encodeURIComponent(path)}`);
  await signInWithForm(page, member.email, member.password);
  await page.waitForURL((url) => url.pathname === path);
}

/** Makes the throwaway member an admin of Test House A, for the admin-only screens. */
async function makeAdmin(member: E2eMember) {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  try {
    await sql`update identity.members set role = 'admin' where id = ${member.memberId}`;
  } finally {
    await sql.end();
  }
}

test.describe("006 the frame", () => {
  test("006 AC-1.1 every framed screen has the top bar with menu or back", async ({
    page,
    member,
  }, testInfo) => {
    const words = wordsFor(isHebrew(testInfo.project.use.locale));
    await signIn(page, member);
    const screen = page.viewportSize()!;
    for (const { path, title } of mainScreens(words)) {
      await page.goto(path);
      const bar = page.locator("header").first();
      await expect(bar.getByRole("heading", { level: 1, name: title }), path).toBeVisible();
      const menu = bar.getByRole("button", { name: words.menu });
      if (isWide(page)) {
        // The sidebar is always there, so there's no menu button.
        await expect(menu, path).toBeHidden();
        continue;
      }
      // A menu button at the start edge, at least 44 × 44.
      await expect(menu, path).toBeVisible();
      const box = (await menu.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      const hebrew = isHebrew(testInfo.project.use.locale);
      if (hebrew) expect(box.x + box.width).toBeGreaterThan(screen.width - 60);
      else expect(box.x).toBeLessThan(60);
      // It opens the drawer.
      await menu.click();
      await expect(page.getByTestId("nav-drawer")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("nav-drawer")).toBeHidden();
    }
  });

  test("006 AC-1.2 the drawer lists the parts, the house's items and sign-out in order", async ({
    page,
    member,
  }, testInfo) => {
    const words = wordsFor(isHebrew(testInfo.project.use.locale));
    await signIn(page, member);
    const navigation = await openNavigation(page);
    const landmark = navigation.getByRole("navigation", { name: words.navigation });
    await expect(landmark).toBeVisible();
    // The logo and the house's name above the list.
    await expect(landmark.getByRole("img", { name: "Homi" })).toBeVisible();
    await expect(landmark.getByTestId("nav-house")).toContainText("Test House A");
    // Today, tasks (spec 007), money and shopping (spec 005); then the house's items, events (spec 007)
    // and documents (spec 010) first; then sign-out, last. On a
    // computer the "+" is at the top: with two kinds (an expense and a shopping
    // item, spec 005 T010) it's a button that opens their menu, not a link.
    if (isWide(page)) {
      await expect(landmark.getByRole("button", { name: words.add })).toBeVisible();
    }
    await expect(landmark.locator("a[data-nav-item]")).toHaveText([
      words.today,
      words.tasks,
      words.money,
      words.shopping,
      words.events,
      words.documents,
      words.houseSettings,
      words.members,
      words.profile,
    ]);
    await expect(landmark.getByRole("button", { name: words.signOut })).toBeVisible();
    const order = await landmark.evaluate((nav) =>
      [...nav.querySelectorAll("a, button")].map((element) => element.textContent?.trim()),
    );
    expect(order.at(-1)).toBe(words.signOut);
    // Each item has an icon, and is at least 44 px tall; Today is current.
    for (const link of await landmark.getByRole("link").all()) {
      await expect(link.locator("svg").first()).toBeVisible();
      expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    await expect(landmark.locator('[aria-current="page"]')).toHaveText(words.today);
  });

  test("006 AC-1.3 items follow the release switches", async ({ page, member }, testInfo) => {
    // Outside production every switch is on: the house's items and money are listed.
    // (Production with switches off: tests/e2e/production/shell.spec.ts.)
    const words = wordsFor(isHebrew(testInfo.project.use.locale));
    await signIn(page, member);
    const navigation = await openNavigation(page);
    await expect(navigation.getByRole("link", { name: words.members })).toBeVisible();
    await expect(navigation.getByRole("link", { name: words.houseSettings })).toBeVisible();
    // Money (task T007), and an expense to add with "+".
    await expect(navigation.getByRole("link", { name: words.money })).toBeVisible();
    // Shopping (spec 005, T008), released with money.
    await expect(navigation.getByRole("link", { name: words.shopping })).toBeVisible();
    await expect(page.locator('[data-testid^="quick-add-"]:visible')).toHaveCount(1);
  });

  test("006 AC-1.4 choosing an item closes the drawer and opens the screen", async ({
    page,
    member,
  }, testInfo) => {
    const words = wordsFor(isHebrew(testInfo.project.use.locale));
    await signIn(page, member);
    for (const { path, title, item } of [...mainScreens(words).slice(1), mainScreens(words)[0]!]) {
      await goTo(page, item);
      await expect(page).toHaveURL((url) => url.pathname === path);
      await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
      await expect(page.getByTestId("nav-drawer")).toHaveCount(0);
      // The item is marked current.
      const navigation = await openNavigation(page);
      await expect(navigation.locator('[aria-current="page"]')).toHaveText(item);
      if (!isWide(page)) await page.keyboard.press("Escape");
    }
    if (isWide(page)) {
      // Back after choosing: the sidebar marks the screen shown, not the
      // item tapped before (review finding).
      await goTo(page, words.members);
      await expect(page).toHaveURL(/\/members$/);
      await page.goBack();
      await expect(page).toHaveURL((url) => url.pathname === "/");
      await expect(page.getByTestId("side-nav").locator('[aria-current="page"]')).toHaveText(
        words.today,
      );
      return;
    }
    // Back after choosing goes to the screen before, not to an open drawer.
    await goTo(page, words.members);
    await expect(page).toHaveURL(/\/members$/);
    await page.goBack();
    await expect(page).toHaveURL((url) => url.pathname === "/");
    await expect(page.getByTestId("nav-drawer")).toHaveCount(0);
    // Closing without choosing leaves the screen as it was.
    await openNavigation(page);
    await page.getByTestId("nav-drawer").getByRole("button", { name: words.close }).click();
    await expect(page).toHaveURL((url) => url.pathname === "/");
    // Choosing the screen already shown just closes the drawer.
    const drawer = await openNavigation(page);
    await drawer.getByRole("link", { name: words.today }).click();
    await expect(page.getByTestId("nav-drawer")).toHaveCount(0);
    await expect(page).toHaveURL((url) => url.pathname === "/");
  });

  test("006 AC-1.5 the drawer keeps focus inside", async ({ page, member }, testInfo) => {
    test.skip(isWide(page), "The sidebar isn't a drawer: nothing to keep focus in.");
    const words = wordsFor(isHebrew(testInfo.project.use.locale));
    await signIn(page, member, "/profile");
    const menu = page.getByRole("button", { name: words.menu });
    await menu.focus();
    await page.keyboard.press("Enter");
    const drawer = page.getByTestId("nav-drawer");
    await expect(drawer.getByRole("link", { name: words.profile })).toBeFocused();
    for (let step = 0; step < 10; step += 1) {
      await page.keyboard.press("Tab");
      expect(await drawer.evaluate((element) => element.contains(document.activeElement))).toBe(
        true,
      );
    }
    await page.keyboard.press("Escape");
    await expect(menu).toBeFocused();
  });

  test("006 AC-1.8 screens inside a part show back", async ({ page, member }, testInfo) => {
    const words = wordsFor(isHebrew(testInfo.project.use.locale));
    await makeAdmin(member);
    await signIn(page, member, "/members/kids/new");
    const bar = page.locator("header").first();
    await expect(bar.getByRole("heading", { level: 1, name: words.addKid })).toBeVisible();
    const back = bar.getByRole("link", { name: words.back });
    await expect(back).toHaveAttribute("href", "/members");
    await expect(bar.getByRole("button", { name: words.menu })).toHaveCount(0);
    // On wide screens the sidebar marks its part, Members, as current.
    // (Phones show back instead of the menu here, so there's no drawer.)
    if (isWide(page)) {
      const navigation = await openNavigation(page);
      await expect(navigation.locator('[aria-current="page"]')).toHaveText(words.members);
    }
    await back.click();
    await expect(page).toHaveURL(/\/members$/);
    await expect(page.getByRole("heading", { level: 1, name: words.members })).toBeVisible();
  });

  test("006 AC-1.9 setup and visitors' screens have no navigation", async ({
    page,
    member,
    browser,
  }) => {
    // Signed out: the homepage, sign-in, privacy and terms.
    const visitor = await browser.newPage({ viewport: page.viewportSize()! });
    for (const path of ["/welcome", "/sign-in", "/privacy", "/terms", "/join"]) {
      await visitor.goto(path);
      await expect(
        visitor.getByRole("navigation", { name: /ניווט ראשי|Main navigation/ }),
        path,
      ).toHaveCount(0);
      await expect(visitor.getByRole("button", { name: /^(תפריט|Menu)$/ }), path).toHaveCount(0);
      await expect(visitor.locator('[data-testid^="quick-add-"]'), path).toHaveCount(0);
    }
    await visitor.close();
    // Signed in, guided setup.
    await signIn(page, member, "/setup/you");
    await expect(page.getByRole("navigation", { name: /ניווט ראשי|Main navigation/ })).toHaveCount(
      0,
    );
    await expect(page.getByTestId("side-nav")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^(תפריט|Menu)$/ })).toHaveCount(0);
  });

  test("006 AC-2.1 the sidebar is always visible from 1024 px with the same items", async ({
    page,
    member,
  }, testInfo) => {
    const hebrew = isHebrew(testInfo.project.use.locale);
    const words = wordsFor(hebrew);
    await signIn(page, member);
    const sidebar = page.getByTestId("side-nav");
    if (!isWide(page)) {
      // Phones: no sidebar; the drawer instead.
      await expect(sidebar).toBeHidden();
      return;
    }
    const screen = page.viewportSize()!;
    for (const { path } of mainScreens(words)) {
      await page.goto(path);
      await expect(page.getByTestId("page-body"), path).toBeVisible();
      await expect(sidebar, path).toBeVisible();
      const box = (await sidebar.boundingBox())!;
      // On the start edge, full height, never over the content.
      if (hebrew) expect(Math.round(box.x + box.width)).toBe(screen.width);
      else expect(Math.round(box.x)).toBe(0);
      expect(Math.round(box.height)).toBe(screen.height);
      const content = (await page.getByTestId("page-body").boundingBox())!;
      if (hebrew) expect(content.x + content.width).toBeLessThanOrEqual(box.x + 1);
      else expect(content.x).toBeGreaterThanOrEqual(box.x + box.width - 1);
    }
    // The "+" at the top (a button: two kinds, spec 005 T010), then the items.
    await expect(sidebar.getByRole("button", { name: words.add })).toBeVisible();
    await expect(sidebar.locator("a[data-nav-item]")).toHaveText([
      words.today,
      words.tasks,
      words.money,
      words.shopping,
      words.events,
      words.documents,
      words.houseSettings,
      words.members,
      words.profile,
    ]);
    // Every item is reached with Tab, in order, with a focus ring.
    await sidebar.getByRole("link", { name: words.today }).focus();
    for (const name of [
      words.tasks,
      words.money,
      words.shopping,
      words.events,
      words.documents,
      words.houseSettings,
      words.members,
      words.profile,
      words.signOut,
    ]) {
      await page.keyboard.press("Tab");
      const focused = page.locator(":focus");
      await expect(focused).toHaveText(name);
      expect(await focused.evaluate((element) => getComputedStyle(element).outlineStyle)).not.toBe(
        "none",
      );
    }
  });

  test("006 AC-2.6 visitors' screens and setup are a centred card on computers", async ({
    page,
    member,
    browser,
  }) => {
    const visitor = await browser.newPage({ viewport: page.viewportSize()! });
    const screen = page.viewportSize()!;
    const check = async (on: import("@playwright/test").Page, path: string) => {
      const card = on.getByTestId("centered-card");
      await expect(card, path).toBeVisible();
      const box = (await card.boundingBox())!;
      if (screen.width >= 1024) {
        // Centred, at most 480 px (672 px for long reading), with the logo.
        expect(Math.abs(box.x + box.width / 2 - screen.width / 2), path).toBeLessThan(2);
        expect(box.width, path).toBeLessThanOrEqual(
          path === "/privacy" || path === "/terms" ? 672 : 480,
        );
        await expect(
          card
            .getByRole("img", { name: "Homi" })
            .or(card.getByText("Homi", { exact: true }))
            .first(),
          path,
        ).toBeVisible();
      } else {
        // On phones, one column across the screen.
        expect(box.width, path).toBeGreaterThan(screen.width - 40);
      }
    };
    for (const path of ["/welcome", "/sign-in", "/privacy", "/terms", "/join"]) {
      await visitor.goto(path);
      await check(visitor, path);
    }
    await visitor.close();
    await signIn(page, member, "/setup/you");
    await check(page, "/setup/you");
  });

  test("006 AC-2.7 crossing 1024 px switches drawer and sidebar and keeps typed text", async ({
    page,
    member,
  }, testInfo) => {
    const words = wordsFor(isHebrew(testInfo.project.use.locale));
    await page.setViewportSize({ width: 900, height: 800 });
    await signIn(page, member, "/profile");
    const name = page.getByLabel(words.name);
    await name.fill("Typed but not saved");
    // Narrow: the drawer is open.
    await page.getByRole("button", { name: words.menu }).click();
    await expect(page.getByTestId("nav-drawer")).toBeVisible();
    // Wider than 1024 px: the drawer closes, the sidebar shows, the text stays.
    await page.setViewportSize({ width: 1100, height: 800 });
    await expect(page.getByTestId("nav-drawer")).toHaveCount(0);
    await expect(page.getByTestId("side-nav")).toBeVisible();
    await expect(page.getByRole("button", { name: words.menu })).toBeHidden();
    await expect(name).toHaveValue("Typed but not saved");
    // Back under 1024 px: the menu button again, the text still there.
    await page.setViewportSize({ width: 1000, height: 800 });
    await expect(page.getByTestId("side-nav")).toBeHidden();
    await expect(page.getByRole("button", { name: words.menu })).toBeVisible();
    await expect(name).toHaveValue("Typed but not saved");
  });
});

test.describe("008 the notification bell", () => {
  test("008 AC-2.2 the bell shows the unread count in the top bar on phones and the sidebar on computers", async ({
    page,
    member,
  }, testInfo) => {
    const hebrew = isHebrew(testInfo.project.use.locale);
    const houseA = SEED_HOUSES.find((house) => house.name === "Test House A")!.id;
    await signIn(page, member);
    const screen = page.viewportSize()!;
    const bell = page.getByTestId("notification-bell").filter({ visible: true });
    // None unread: the bell, with no number.
    await expect(bell).toHaveCount(1);
    await expect(bell.getByTestId("notification-count")).toHaveCount(0);
    await expect(bell).toHaveAccessibleName(hebrew ? "התראות" : "Notifications");

    for (let index = 0; index < 3; index += 1) {
      await addNotificationTo(houseA, member.memberId, {
        type: "test",
        link: "/profile/notifications",
      });
    }
    await page.reload();
    await expect(bell.getByTestId("notification-count")).toHaveText("3");
    await expect(bell).toHaveAccessibleName(
      hebrew ? "3 התראות שלא נקראו" : "3 unread notifications",
    );
    const box = (await bell.boundingBox())!;
    if (isWide(page)) {
      // In the sidebar, on the start edge.
      await expect(page.getByTestId("side-nav").getByTestId("notification-bell")).toBeVisible();
      if (hebrew) expect(box.x).toBeGreaterThan(screen.width - 256);
      else expect(box.x + box.width).toBeLessThan(256);
    } else {
      // In the top bar, at the end edge.
      await expect(page.locator("header").first().getByTestId("notification-bell")).toBeVisible();
      if (hebrew) expect(box.x).toBeLessThan(60);
      else expect(box.x + box.width).toBeGreaterThan(screen.width - 60);
    }

    // More than 9: "9+". The bell opens the list.
    for (let index = 0; index < 8; index += 1) {
      await addNotificationTo(houseA, member.memberId, {
        type: "test",
        link: "/profile/notifications",
      });
    }
    await page.reload();
    await expect(bell.getByTestId("notification-count")).toHaveText("9+");
    await bell.click();
    await page.waitForURL((url) => url.pathname === "/notifications");
  });
});
