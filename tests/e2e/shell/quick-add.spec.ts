import { expect, test } from "../fixtures";
import { signInWithForm } from "../helpers";

// Spec 006, T003: "+" for quick add. Until money is on the frame (task T007)
// nothing can be added, so there's no "+" anywhere (AC-1.6: with nothing to
// add, no button). T007 adds the expense kind and its tests here.

test("006 AC-1.6 with nothing to add there's no plus button", async ({ page, member }) => {
  await page.goto("/sign-in");
  await signInWithForm(page, member.email, member.password);
  for (const path of ["/", "/members", "/profile", "/settings/house"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 }), path).toBeVisible();
    await expect(page.locator('[data-testid^="quick-add-"]'), path).toHaveCount(0);
  }
});
