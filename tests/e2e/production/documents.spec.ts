import { randomUUID } from "node:crypto";

import { createServerClient } from "@supabase/ssr";

import { SEED_HOUSES } from "../../../scripts/seed.ts";
import { addDocumentTo, expect, removeDocument, test } from "../fixtures";

// Spec 010 (AC-8.6): on a production-mode build (HOMI_ENV=production,
// playwright.config.ts "production-mode") with the `documents` switch off, as
// it is until the product owner turns it on, there's no Documents in the
// menu, and every documents address answers "page not found", even for a
// real document of the member's house. That every documents action refuses
// while the switch is off is checked in
// src/app/(app)/(shell)/documents/release-gate.test.ts.

const houseA = SEED_HOUSES.find((house) => house.name === "Test House A")!.id;

test("010 AC-8.6 with documents off there's no Documents in navigation and /documents is page not found", async ({
  page,
  context,
  member,
  baseURL,
}) => {
  test.setTimeout(90_000);
  const document = await addDocumentTo(houseA, {
    name: `Gate check ${randomUUID().slice(0, 8)}`,
    type: "insurance",
    expiresOn: "2030-01-01",
  });
  try {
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
    await context.addCookies(cookies.map(({ name, value }) => ({ name, value, url: baseURL! })));

    await page.goto("/");
    await expect(page.getByText(member.displayName)).toBeVisible();
    await expect(page.getByRole("link", { name: /^(מסמכים|Documents)$/ })).toHaveCount(0);
    await expect(page.locator('a[href^="/documents"]')).toHaveCount(0);

    for (const path of [
      "/documents",
      "/documents/new",
      "/documents/deleted",
      `/documents/${document}`,
      `/documents/${document}/edit`,
    ]) {
      await page.goto(path);
      await expect(
        page.getByRole("heading", { name: /הדף לא נמצא|Page not found/ }),
        path,
      ).toBeVisible();
    }
  } finally {
    await removeDocument(document);
  }
});
