import { spawnSync } from "node:child_process";

import { describe, expect, it } from "vitest";

/** Runs prune.sh on a fake folder listing; returns the names it would delete. */
function toDelete(listing: string[]): string[] {
  const result = spawnSync("bash", ["scripts/backup/prune.sh"], {
    input: listing.map((name) => `${name}\n`).join(""),
    encoding: "utf8",
  });
  expect(result.stderr).toBe("");
  expect(result.status).toBe(0);
  return result.stdout.split("\n").filter((line) => line !== "");
}

/** The name of the backup taken on day `day` of December 2026, at 00:30:12 UTC. */
function copy(day: number): string {
  return `homi-prod-2026-12-${String(day).padStart(2, "0")}T003012Z.tar.gz.age`;
}

/** Days 1..count, shuffled, so the script can't rely on the listing's order. */
function shuffledCopies(count: number): string[] {
  const days = Array.from({ length: count }, (_, index) => index + 1);
  return days.sort((a, b) => ((a * 7) % 31) - ((b * 7) % 31)).map(copy);
}

describe("scripts/backup/prune.sh", () => {
  it("AC-6.2 keeps the newest 30 copies", () => {
    // 31 copies: the one just saved makes 31, so the oldest goes.
    expect(toDelete(shuffledCopies(31))).toEqual([copy(1)]);
  });

  it("AC-6.2 keeps the newest 30 copies when many older ones are left over", () => {
    const deleted = toDelete(
      shuffledCopies(31).concat(["homi-prod-2025-01-01T000000Z.tar.gz.age"]),
    );
    expect(deleted).toEqual([copy(1), "homi-prod-2025-01-01T000000Z.tar.gz.age"]);
  });

  it("AC-6.2 deletes nothing while there are 30 copies or fewer", () => {
    expect(toDelete(shuffledCopies(30))).toEqual([]);
    expect(toDelete([copy(5)])).toEqual([]);
    expect(toDelete([])).toEqual([]);
  });

  it("AC-6.2 never deletes files that aren't backup copies", () => {
    const others = [
      "notes.txt",
      "homi-prod-latest.tar.gz.age",
      `${copy(1)}.partial`,
      "homi-prod-2026-12-01T003012Z.sql",
      `old/${copy(1)}`,
    ];
    expect(toDelete([...others, ...shuffledCopies(30)])).toEqual([]);
  });
});
