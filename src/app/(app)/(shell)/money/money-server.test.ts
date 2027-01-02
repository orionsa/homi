import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { afterMoneyChange } from "./money-server";

// Spec 009 (User Story 2, SC-004), found in the owner's first manual round:
// a budget alert reached the notifications list but no phone notification
// followed, because money's actions left sending to the once-a-minute job
// (which never runs locally). After any money change the house's due
// notifications now go out right after the response, as in tasks and
// shopping (spec 008, research R4).

const calls = vi.hoisted(() => ({ revalidated: [] as string[], sent: [] as string[] }));
const membership = vi.hoisted(() => ({ value: { house: { id: "h1" } } as object | null }));

vi.mock("next/cache", () => ({
  revalidatePath: (path: string) => calls.revalidated.push(path),
}));
vi.mock("@/lib/auth", () => ({
  getSession: async () => null,
  requireMember: async () => null,
  getMembership: async () => membership.value,
}));
vi.mock("@/lib/notifications/send-after", () => ({
  sendHouseAfterResponse: (houseId: string) => calls.sent.push(houseId),
}));

beforeEach(() => {
  calls.revalidated = [];
  calls.sent = [];
  membership.value = { house: { id: "h1" } };
});

describe("after a money change", () => {
  it("009 AC-2.1 a money change sends the house's due notifications right after the response", async () => {
    await afterMoneyChange();
    expect(calls.sent).toEqual(["h1"]);
    // Money's pages and home still show the change (spec 003, AC-1.6).
    expect(calls.revalidated).toEqual(["/money", "/"]);
  });

  it("009 AC-2.1 without a house nothing is sent", async () => {
    membership.value = null;
    await afterMoneyChange();
    expect(calls.sent).toEqual([]);
  });

  it("009 AC-2.1 every money action that saves calls afterMoneyChange", () => {
    const money = join(process.cwd(), "src/app/(app)/(shell)/money");
    const filesUnder = (folder: string): string[] =>
      readdirSync(folder).flatMap((name) => {
        const path = join(folder, name);
        return statSync(path).isDirectory() ? filesUnder(path) : [path];
      });
    const actions = [
      // Not the export's: it copies the money out and changes none of it (spec 011).
      ...filesUnder(money).filter(
        (path) => path.endsWith("actions.ts") && !path.endsWith(join("export", "actions.ts")),
      ),
      // Finishing a shopping trip adds money expenses (spec 005).
      join(process.cwd(), "src/app/(app)/(shell)/shopping/lists/[id]/finish/actions.ts"),
    ];
    // Spec 015: these only read.
    const reading = ["findRepeatsAction", "loadAnswersAction"];
    let saving = 0;
    for (const file of actions) {
      for (const action of readFileSync(file, "utf8")
        .split(/\nexport async function /)
        .slice(1)) {
        if (!action.includes("withUserTransaction")) continue;
        const name = action.slice(0, action.indexOf("("));
        if (reading.includes(name)) continue;
        saving += 1;
        expect(action, `${file} ${name}`).toMatch(/await afterMoneyChange\(\);/);
      }
    }
    expect(saving).toBeGreaterThan(20);
  });
});
