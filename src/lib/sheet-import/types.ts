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
