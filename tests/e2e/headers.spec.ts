import { expect, test } from "@playwright/test";

import { addDocumentFile, addDocumentTo, houseOfTwo, test as withPeople } from "./fixtures";
import { clearCookiesKeepingDesign, signInTo, signInWithForm, watchCspViolations } from "./helpers";

// Spec 001, T027: security headers and the Content Security Policy (AC-7.4),
// on the production build these tests run against (playwright.config.ts).

test("AC-7.4 security headers present", async ({ page }) => {
  const pages: string[] = [];

  const signInPage = await page.goto("/sign-in");
  pages.push("/sign-in");
  await signInWithForm(page, "adult.a@example.com");
  const responses = [signInPage];
  for (const path of ["/", "/profile"]) {
    responses.push(await page.goto(path));
    pages.push(path);
  }

  for (const [index, response] of responses.entries()) {
    const path = pages[index];
    const headers = response!.headers();
    const csp = headers["content-security-policy"] ?? "";
    expect(csp, path).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/=]+' 'strict-dynamic'/);
    expect(csp, path).toContain("frame-ancestors 'none'");
    expect(csp, path).toMatch(/connect-src 'self' https?:\/\/\S+ wss?:\/\/\S+(;|$)/);
    expect(headers["strict-transport-security"], path).toMatch(/^max-age=\d+/);
    expect(headers["x-content-type-options"], path).toBe("nosniff");
    expect(headers["referrer-policy"], path).toBe("strict-origin-when-cross-origin");
    expect(headers["permissions-policy"], path).toContain("camera=()");
  }

  // A fresh nonce on every request.
  const again = await page.goto("/");
  const nonceOf = (csp: string | undefined) => csp?.match(/'nonce-([^']+)'/)?.[1];
  expect(nonceOf(again?.headers()["content-security-policy"])).not.toBe(
    nonceOf(responses[1]!.headers()["content-security-policy"]),
  );
});

test("AC-7.4 no CSP violations during sign-in", async ({ page }) => {
  const violations = watchCspViolations(page);

  await page.goto("/profile");
  await signInWithForm(page, "adult.a@example.com");
  await expect(page).toHaveURL(/\/profile$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  // Moving between screens in the app loads more scripts under the same policy.
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: /^(היום|Today)$/ })).toBeVisible();

  expect(violations).toEqual([]);
});

test("AC-7.4 no CSP violations in the component gallery", async ({ page }) => {
  const violations = watchCspViolations(page);
  // The Checkbox's server HTML carries Radix's style attributes (decision #46).
  await page.goto("/dev/ui");
  await expect(page.getByRole("checkbox").first()).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(violations).toEqual([]);
});

// Spec 010, T013: a document's file is served by Homi, with the person's
// session, never by a lasting public link (AC-8.2, contracts/routes.md).
withPeople(
  "010 AC-8.2 a document file is served by Homi with a private cache, nosniff and, for a PDF, a sandbox",
  async ({ page, newcomer, outsider }) => {
    const house = await houseOfTwo("Document files house", newcomer, outsider, "en");
    const id = await addDocumentTo(house.houseId, {
      name: "Car insurance",
      type: "insurance",
      expiresOn: "2030-01-01",
    });
    const pdf = await addDocumentFile(house.houseId, id, {
      type: "application/pdf",
      name: "פוליסה 2030.pdf",
    });
    await signInTo(page, newcomer, "/documents");

    const response = await page.request.get(`/document-files/${pdf}`);
    expect(response.status()).toBe(200);
    const headers = response.headers();
    expect(headers["content-type"]).toBe("application/pdf");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["cache-control"]).toBe("private, max-age=31536000, immutable");
    expect(headers["content-security-policy"]).toBe("sandbox");
    expect(headers["content-disposition"]).toBe(
      `inline; filename*=UTF-8''${encodeURIComponent("פוליסה 2030.pdf")}`,
    );

    // A photo: the same private cache and nosniff, shown as an image.
    const photoDocument = await addDocumentTo(house.houseId, {
      name: "Fridge warranty",
      type: "warranty",
      expiresOn: "2030-01-01",
    });
    const photo = await addDocumentFile(house.houseId, photoDocument, {
      type: "image/webp",
      name: "receipt.webp",
    });
    const image = await page.request.get(`/document-files/${photo}`);
    expect(image.status()).toBe(200);
    expect(image.headers()["content-type"]).toBe("image/webp");
    expect(image.headers()["x-content-type-options"]).toBe("nosniff");
    expect(image.headers()["cache-control"]).toBe("private, max-age=31536000, immutable");

    // The old file of a document is no longer served once it has a new one.
    await addDocumentFile(house.houseId, id, { type: "application/pdf", name: "new.pdf" });
    expect((await page.request.get(`/document-files/${pdf}`)).status()).toBe(404);

    // Signed out, nothing.
    await clearCookiesKeepingDesign(page.context());
    expect((await page.request.get(`/document-files/${photo}`)).status()).toBe(404);
  },
);
