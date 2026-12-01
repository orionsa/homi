import { expect, test } from "./fixtures";
import { isHebrew, signInWithForm } from "./helpers";

// Spec 001, T021 (AC-1.2): the placeholder home screen, for a member whose
// language matches the project (he or en).

test("AC-1.2 home shows house and member", async ({ page, member }, testInfo) => {
  const hebrew = isHebrew(testInfo.project.use.locale);
  await page.goto("/");
  await signInWithForm(page, member.email, hebrew, member.password);
  await expect(page).toHaveURL(/\/$/);

  await expect(page.getByRole("heading", { name: "Homi" })).toBeVisible();
  await expect(page.getByText("Test House A")).toBeVisible();
  await expect(page.getByText(member.displayName, { exact: true })).toBeVisible();
  const avatar = page.getByRole("img", { name: member.displayName });
  await expect(avatar).toHaveText(member.initials);
  await expect(page.locator("html")).toHaveAttribute("dir", hebrew ? "rtl" : "ltr");

  await expect(page.getByRole("link", { name: hebrew ? "פרופיל" : "Profile" })).toHaveAttribute(
    "href",
    "/profile",
  );
  await expect(page.getByRole("button", { name: hebrew ? "יציאה" : "Sign out" })).toBeVisible();

  // Long names are cut with "…" instead of breaking the layout.
  for (const text of ["Test House A", member.displayName]) {
    await expect(page.getByText(text, { exact: true })).toHaveCSS("text-overflow", "ellipsis");
  }

  // In Hebrew the avatar sits at the right-hand (start) edge of the card.
  const avatarBox = await avatar.boundingBox();
  const nameBox = await page.getByText(member.displayName, { exact: true }).boundingBox();
  expect(hebrew ? avatarBox!.x > nameBox!.x : avatarBox!.x < nameBox!.x).toBe(true);
});
