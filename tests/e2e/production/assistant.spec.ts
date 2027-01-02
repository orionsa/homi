import { expect, test } from "../fixtures";
import { signInMember } from "./sign-in-member";

// Spec 016 (FR-016): on the production-mode build, with `assistant` off as it is
// until the owner turns it on. This copy has no assistant settings either; that
// the switch alone closes the bot is in tests/integration/assistant-safety.test.ts,
// and that it alone hides the screens in the (shell)/profile release-gate test.
test("016 FR-016 with the assistant off there is no trace of it", async ({
  page,
  context,
  member,
  baseURL,
}) => {
  await signInMember(context, member, baseURL!);
  // House settings is hidden here too; its card's own gate is in that same unit test.
  await page.goto("/profile");
  await expect(page.getByTestId("page-body")).toBeVisible();
  await expect(page.getByText(/טלגרם|Telegram|העוזרת/)).toHaveCount(0);
  for (const path of ["/profile/telegram", "/settings/house/assistant"]) {
    await page.goto(path);
    await expect(
      page.getByRole("heading", { name: /הדף לא נמצא|Page not found/ }),
      path,
    ).toBeVisible();
  }
  const answer = await context.request.post("/api/telegram", { data: { update_id: 1 } });
  expect(answer.status()).toBe(404);
  // Nothing goes to these services here, so the privacy page doesn't name them.
  await page.goto("/privacy");
  await expect(page.getByText(/Telegram|טלגרם/)).toHaveCount(0);
});
