import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { linkSchema } from "@/modules/notifications";

// Spec 008 (AC-7.2): a notification only ever opens a page inside Homi, and
// that page needs the person's house. The database refuses any other link
// (migration 0021) and so does enqueue (linkSchema). This test finds every
// link the app gives a notification and checks that its page sits under
// src/app/(app)/(shell), whose layout sends signed-out visitors to sign-in
// and people without a house away (src/app/(app)/layout.tsx).

const SRC = join(process.cwd(), "src");
const SHELL = join(SRC, "app/(app)/(shell)");

function filesUnder(folder: string): string[] {
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

/** Every link given to a notification: `link: "/..."` or `link: \`/...\``, and named link constants. */
function notificationLinks(): { path: string; link: string }[] {
  const found: { path: string; link: string }[] = [];
  for (const path of filesUnder(SRC)) {
    if (!/\.ts$/.test(path) || path.endsWith(".test.ts")) continue;
    const source = readFileSync(path, "utf8");
    if (!/\benqueue\(|notifications\.queue|addTest|summary/.test(source)) continue;
    const pattern =
      /(?:\blink:\s*|const (?:TEST_LINK|taskLink)\s*=\s*(?:\([^)]*\)\s*=>\s*)?)(["`])(\/[^"`]*)\1/g;
    for (const match of source.matchAll(pattern)) found.push({ path, link: match[2]! });
  }
  return found;
}

/** Whether the shell has a page for a link (an id in `${...}` matches a [param] folder). */
function hasShellPage(link: string): boolean {
  const segments = link.split("?")[0]!.split("/").filter(Boolean);
  let folder = SHELL;
  for (const segment of segments) {
    const names = readdirSync(folder).filter((name) => statSync(join(folder, name)).isDirectory());
    const exact = names.find((name) => name === segment);
    const param = names.find((name) => /^\[[^.\]]+\]$/.test(name));
    const next = segment.startsWith("${") || !exact ? param : exact;
    if (!next) return false;
    folder = join(folder, next);
  }
  return readdirSync(folder).includes("page.tsx");
}

describe("notification links", () => {
  it("008 AC-7.2 a notification links only inside Homi and its page needs the house", () => {
    const links = notificationLinks();
    // Tasks, reminders (tasks and events), shopping, bills, the test and the summary.
    for (const start of ["/tasks/", "/events/", "/shopping/lists/", "/money/bills/"]) {
      expect(
        links.some(({ link }) => link.startsWith(start)),
        start,
      ).toBe(true);
    }
    expect(links.map(({ link }) => link)).toEqual(
      expect.arrayContaining(["/profile/notifications", "/notifications"]),
    );
    for (const { path, link } of links) {
      const example = link.replace(/\$\{[^}]+\}/g, "x");
      expect(linkSchema.safeParse(example).success, `${path}: ${link}`).toBe(true);
      expect(hasShellPage(link), `${path}: ${link}`).toBe(true);
    }
  });
});
