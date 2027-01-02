import { describe, expect, it } from "vitest";

import {
  date,
  FIRST_MONTH,
  PROBLEMS,
  shekels,
  tabOf,
  type Typed,
} from "../../../tests/fakes/old-sheets";
import { findTables } from "./find-tables";
import { suggestColumns } from "./suggest-columns";

const suggested = (...rows: Typed[][]) => suggestColumns(findTables(tabOf(rows))[0]!);

describe("what a table probably is", () => {
  it("015 AC-1.4 columns are suggested from Hebrew and English titles", () => {
    expect(findTables(FIRST_MONTH).map(suggestColumns)).toEqual([
      // The area is the category and the item the description; the adult can choose the item for both.
      { kind: "expenses", columns: { category: 0, description: 1, must: 2, amount: 3 } },
      {
        kind: "expenses",
        columns: { date: 0, category: 1, description: 2, must: 3, amount: 4 },
      },
      { kind: "income", columns: { label: 0, amount: 1 } },
    ]);
    // Half the values being odd doesn't hide a column.
    expect(suggestColumns(findTables(PROBLEMS)[0]!)).toEqual({
      kind: "expenses",
      columns: { date: 0, category: 1, description: 2, must: 3, amount: 4 },
    });
  });

  it("015 AC-1.4 a column is suggested only where its values fit", () => {
    expect(
      suggested(
        ["Date", "Category", "Amount", "Price"],
        ["soon", "Food", "a lot", shekels(20)],
        ["later", "Food", "more", shekels(30)],
      ),
    ).toEqual({ kind: "expenses", columns: { category: 1, amount: 3 } });
    // An empty column holds nothing to import.
    expect(suggested(["Date", "Category", "Details", "Amount"], [null, "Food", null, 20])).toEqual({
      kind: "expenses",
      columns: { category: 1, amount: 3 },
    });
  });

  it("finds words inside longer titles, and real dates", () => {
    expect(
      suggested(["Purchase date", "סעיף (ראשי)", "Amount, ₪"], [date("2026-01-14"), "Food", 20]),
    ).toEqual({ kind: "expenses", columns: { date: 0, category: 1, description: 1, amount: 2 } });
  });

  it("a table without titles gets only what can't be anything else", () => {
    expect(suggested(["Food", "Bread", 20], ["Food", "Milk", 30])).toEqual({
      kind: "expenses",
      columns: { amount: 2 },
    });
  });

  it("a table with no amounts isn't one to import", () => {
    expect(suggested(["Name", "Phone"], ["Plumber", "Dana knows"])).toEqual({
      kind: "skip",
      columns: {},
    });
  });
});
