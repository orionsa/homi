import { randomUUID } from "node:crypto";

import type { BrowserContext } from "@playwright/test";
import { createServerClient } from "@supabase/ssr";

import { seedBudgetsId } from "../../../scripts/seed-budgets.ts";
import { SEED_HOUSES } from "../../../scripts/seed.ts";
import { addDocumentTo, expect, removeDocument, test } from "../fixtures";

// Spec 010 (AC-8.6), every item in one place (T023): on a production-mode
// build (HOMI_ENV=production, playwright.config.ts "production-mode") with
// the `documents` switch off, as it is until the product owner turns it on,
// there's no Documents in the menu, no Renewals on Today or in personal
// settings, every documents address and file answers "page not found", even
// for a real document of the member's house, and so does its bill. That
// every documents action refuses while the switch is off is checked in
// src/app/(app)/(shell)/documents/release-gate.test.ts.

const houseA = SEED_HOUSES.find((house) => house.name === "Test House A")!.id;

/** Signs the seeded member in through Supabase directly (the sign-in page is the same in any mode). */
async function signIn(
  context: BrowserContext,
  member: { email: string; password: string },
  baseURL: string,
): Promise<void> {
  const cookies: { name: string; value: string }[] = [];
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => [],
        setAll: (set: { name: string; value: string }[]) => {
          cookies.push(...set);
        },
      },
    },
  );
  const { error } = await supabase.auth.signInWithPassword({
    email: member.email,
    password: member.password,
  });
  expect(error).toBeNull();
  await context.addCookies(cookies.map(({ name, value }) => ({ name, value, url: baseURL })));
}

test("010 AC-8.6 with documents off there's no Documents, no document pages or files, no bill documents, no Renewals on Today or in settings", async ({
  page,
  context,
  member,
  baseURL,
}) => {
  test.setTimeout(120_000);
  // A real document of the member's house, expired, so it would be on Today too.
  const document = await addDocumentTo(houseA, {
    name: `Gate check ${randomUUID().slice(0, 8)}`,
    type: "insurance",
    expiresOn: "2020-01-01",
    billId: seedBudgetsId(houseA, "bill-car-insurance"),
  });
  try {
    await signIn(context, member, baseURL!);

    // Navigation and Today.
    await page.goto("/");
    await expect(page.getByText(member.displayName)).toBeVisible();
    await expect(page.getByRole("link", { name: /^(מסמכים|Documents)$/ })).toHaveCount(0);
    await expect(page.locator('a[href^="/documents"]')).toHaveCount(0);
    await expect(page.getByTestId("today-renewals")).toHaveCount(0);
    await expect(page.getByText(/Gate check/)).toHaveCount(0);

    // Every documents page, and the linked bill's page (money is off too, so
    // its documents can't show; the page's own switch is checked in
    // src/app/(app)/(shell)/documents/release-gate.test.ts).
    for (const path of [
      "/documents",
      "/documents/new",
      "/documents/deleted",
      `/documents/${document}`,
      `/documents/${document}/edit`,
      `/money/bills/${seedBudgetsId(houseA, "bill-car-insurance")}`,
    ]) {
      await page.goto(path);
      await expect(
        page.getByRole("heading", { name: /הדף לא נמצא|Page not found/ }),
        path,
      ).toBeVisible();
    }

    // A document's file address answers as if nothing were there.
    const file = await page.request.get(
      `/document-files/${houseA}/documents/${document}/${randomUUID()}.pdf`,
    );
    expect(file.status()).toBe(404);

    // "Renewals" isn't in personal settings.
    await page.goto("/profile");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText(/^(חידושים|Renewals)$/)).toHaveCount(0);
  } finally {
    await removeDocument(document);
  }
});
