/**
 * What Homi reads of a spreadsheet chosen for an import (spec 015, research
 * R3). In src/lib because both sides use it: the google module, which reads,
 * and the import's page, which runs in the browser and can't load a module's
 * index.ts.
 */

/** A tab the adult can choose: an ordinary grid, not a chart's own tab. */
export type SheetTabName = {
  /** Google's number for the tab; the first one is often 0. */
  id: number;
  title: string;
  hidden: boolean;
};

export type SpreadsheetTabs = { name: string; tabs: SheetTabName[] };

/**
 * One cell with something in it: what the sheet shows, and the number behind
 * it when it is one. A date is Google's number of days since 30 December 1899.
 */
export type SheetCell = {
  text: string;
  number?: number;
  kind: "text" | "number" | "date" | "error";
};

/** Cells merged into one. Rows and columns count from 0; `bottom` and `right` are the first ones outside. */
export type SheetMerge = { top: number; bottom: number; left: number; right: number };

/** All of one tab: its rows from the first, each up to its last filled cell. Empty cells are null. */
export type SheetTab = { rows: (SheetCell | null)[][]; merges: SheetMerge[] };
