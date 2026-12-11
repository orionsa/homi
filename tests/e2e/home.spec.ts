import { expect, test } from "./fixtures";
import { isHebrew, openNavigation, signInWithForm } from "./helpers";

// Spec 001, T021 (AC-1.2): the home screen, for a member whose language
// matches the project (he or en). Since spec 006 the links to Profile and the
// sign-out button live in the navigation, not on the home screen itself.

test("AC-1.2 home shows house and member", async ({ page, member }, testInfo) => {
  const hebrew = isHebrew(testInfo.project.use.locale);
  await page.goto("/sign-in");
  await signInWithForm(page, member.email, member.password);
  await expect(page).toHaveURL(/\/$/);

  await expect(
    page.getByRole("heading", { level: 1, name: hebrew ? "היום" : "Today" }),
  ).toBeVisible();
  const body = page.getByTestId("page-body");
  await expect(body.getByText("Test House A")).toBeVisible();
  await expect(body.getByText(member.displayName, { exact: true })).toBeVisible();
  const avatar = body.getByRole("img", { name: member.displayName });
  await expect(avatar).toHaveText(member.initials);
  await expect(page.locator("html")).toHaveAttribute("dir", hebrew ? "rtl" : "ltr");

  // Long names are cut with "…" instead of breaking the layout.
  for (const text of ["Test House A", member.displayName]) {
    await expect(body.getByText(text, { exact: true })).toHaveCSS("text-overflow", "ellipsis");
  }

  // In Hebrew the avatar sits at the right-hand (start) edge of the card.
  const avatarBox = await avatar.boundingBox();
  const nameBox = await body.getByText(member.displayName, { exact: true }).boundingBox();
  expect(hebrew ? avatarBox!.x > nameBox!.x : avatarBox!.x < nameBox!.x).toBe(true);

  // Profile and sign-out are in the navigation.
  const navigation = await openNavigation(page);
  await expect(
    navigation.getByRole("link", { name: hebrew ? "פרופיל" : "Profile" }),
  ).toHaveAttribute("href", "/profile");
  await expect(
    navigation.getByRole("button", { name: hebrew ? "יציאה" : "Sign out" }),
  ).toBeVisible();
});
