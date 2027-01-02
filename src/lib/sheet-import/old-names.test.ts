import { describe, expect, it } from "vitest";

import { FIRST_MONTH, tabOf } from "../../../tests/fakes/old-sheets";
import { findTables } from "./find-tables";
import { incomeLines, mustValues, oldCategories, suggestMust } from "./old-names";
import { readRows } from "./read-rows";
import { suggestColumns } from "./suggest-columns";

const rowsOf = (tab: ReturnType<typeof tabOf>) =>
  readRows(
    findTables(tab).map((table) => ({ table, ...suggestColumns(table) })),
    "2026-01",
  );

describe("the names an old sheet used", () => {
  it("015 AC-2.1 old names are listed once with rows and money", () => {
    expect(oldCategories(rowsOf(FIRST_MONTH))).toEqual([
      { key: "דיור", name: "דיור", rows: 3, sum: 223_033 },
      { key: "תקשורת", name: "תקשורת", rows: 2, sum: 15_000 },
      // Written twice, with different spaces.
      { key: "סופר/פארם", name: "סופר/פארם", rows: 2, sum: 35_250 },
      { key: "דלק/רכב", name: "דלק/רכב", rows: 1, sum: 22_000 },
      { key: "אוכל בחוץ", name: "אוכל בחוץ", rows: 1, sum: 9_500 },
      { key: "", name: "", rows: 1, sum: 12_000 },
    ]);
  });

  it("015 AC-2.4 rows with no category are one name", () => {
    const tab = tabOf([
      ["Date", "Category", "Details", "Amount"],
      [1, null, "Gift", 10],
      [2, "Home", "Lamp", 20],
      [3, null, "Cake", 30],
    ]);
    expect(oldCategories(rowsOf(tab))).toEqual([
      { key: "", name: "", rows: 2, sum: 4000 },
      { key: "home", name: "Home", rows: 1, sum: 2000 },
    ]);
  });

  it("015 AC-4.1 each line of an income table is listed once, its totals too", () => {
    expect(incomeLines(rowsOf(FIRST_MONTH)).map(({ name, sum }) => [name, sum])).toEqual([
      ["משכורת דנה", 900_000],
      ["משכורת עומר", 800_000],
      ["סה״כ הכנסות", 1_700_000],
      ["יתרה", 1_383_217],
    ]);
  });
});

describe("must or nice-to-have", () => {
  it("015 AC-1.8 must or nice-to-have is suggested only when clear", () => {
    for (const must of ["הכרחי", "Must", "needed", "YES", "TRUE"]) {
      expect(suggestMust(must), must).toBe(true);
    }
    for (const nice of ["לא הכרחי", "מותרות", "Nice-to-have", "luxury", "FALSE"]) {
      expect(suggestMust(nice), nice).toBe(false);
    }
    for (const unclear of ["maybe", "2", "הכרחי אולי", "?"]) {
      expect(suggestMust(unclear), unclear).toBeNull();
    }
    expect(mustValues(rowsOf(FIRST_MONTH))).toEqual([
      { key: "הכרחי", value: "הכרחי", rows: 6, suggested: true },
      { key: "מותרות", value: "מותרות", rows: 1, suggested: false },
      { key: "לא הכרחי", value: "לא הכרחי", rows: 2, suggested: false },
    ]);
  });
});
