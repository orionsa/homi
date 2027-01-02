import { type Month } from "@/lib/months";
import {
  findTables,
  suggestColumns,
  tableAt,
  withoutAbsent,
  type CategoryTarget,
  type ColumnRole,
  type Decision,
  type FoundTable,
  type ImportRepeats,
  type ImportTable,
  type SheetTab,
  type SpreadsheetTabs,
  type TableAnswer,
  type TableKind,
  type TableShape,
} from "@/lib/sheet-import";

/**
 * What the adult answered so far in an import, step by step (spec 015,
 * contracts/import.md "The steps"; research R4). It lives only in the page:
 * nothing half-done is sent or saved. Every change here returns new answers, and
 * what can be worked out from the answers is never kept beside them. Pure.
 */

/** The chosen spreadsheet, as the page was opened with it. */
export type ImportFile = SpreadsheetTabs & { fileId: string };

/** The steps in their order, as they're named in the page's address (`?step=`). */
export const STEPS = ["start", "tables", "match", "review", "preview"] as const;
export type Step = (typeof STEPS)[number];

export type TableDraft = TableShape & TableAnswer;

export type Answers = {
  /** Empty until the adult chooses them: nothing suggests a month (AC-1.5). */
  year: number | null;
  monthNumber: number | null;
  tabId: number | null;
  /** The chosen tab's cells, once they're read. */
  tab: SheetTab | null;
  tables: TableDraft[];
  /** The adult changed something about the tables. */
  tablesChanged: boolean;
  /** Step 3: what each old name is in Homi, by its key. Only what the adult chose themselves. */
  categories: ReadonlyMap<string, CategoryTarget | "skip">;
  newCategories: readonly NewCategory[];
  must: ReadonlyMap<string, boolean>;
  /** The ticked income lines, with whose each is. */
  incomes: ReadonlyMap<string, { memberId: string | null }>;
  /** Who paid all the expenses (AC-1.11). */
  payerId: string;
  /** What's already in Homi in the month, looked up when the matching is done (AC-3.7). */
  repeats: (ImportRepeats & { month: Month }) | null;
  /** What the adult decided about rows, by the row's key (AC-3.10, AC-3.11). */
  decisions: ReadonlyMap<string, MadeDecision>;
};

/** A decision, with what the row looked like then: a row that changed since is asked about again. */
export type MadeDecision = { decision: Decision; seen: string };

/** A category this import will make, and only if it's imported (AC-2.5). */
export type NewCategory = { ref: string; name: string };

/** A spreadsheet with one tab has it chosen already (AC-1.2). */
export const firstAnswers = (tabs: readonly { id: number }[], me: string): Answers => ({
  year: null,
  monthNumber: null,
  tabId: tabs.length === 1 ? tabs[0]!.id : null,
  tab: null,
  tables: [],
  tablesChanged: false,
  categories: new Map(),
  newCategories: [],
  must: new Map(),
  incomes: new Map(),
  payerId: me,
  repeats: null,
  decisions: new Map(),
});

/** The chosen month, or null while the month or the year is missing. */
export const monthChosen = ({ year, monthNumber }: Answers): Month | null =>
  year === null || monthNumber === null ? null : `${year}-${String(monthNumber).padStart(2, "0")}`;

/** The chosen year's months that can be imported; with no year yet, all twelve. */
export const monthsIn = (importable: readonly Month[], year: number | null): number[] =>
  Array.from({ length: 12 }, (_, index) => index + 1).filter(
    (month) => year === null || importable.includes(`${year}-${String(month).padStart(2, "0")}`),
  );

const NO_REVIEW = { repeats: null, decisions: new Map<string, MadeDecision>() };

/** The decisions were about rows in the last month, so another one starts the review again. */
const inMonth = (before: Answers, after: Answers): Answers =>
  monthChosen(before) === monthChosen(after) ? after : { ...after, ...NO_REVIEW };

export const chooseMonth = (answers: Answers, monthNumber: number | null): Answers =>
  inMonth(answers, { ...answers, monthNumber });

/** A year that doesn't have the chosen month (it isn't over yet) leaves the month to be chosen again. */
export const chooseYear = (
  answers: Answers,
  year: number | null,
  importable: readonly Month[],
): Answers =>
  inMonth(answers, {
    ...answers,
    year,
    monthNumber:
      answers.monthNumber !== null && monthsIn(importable, year).includes(answers.monthNumber)
        ? answers.monthNumber
        : null,
  });

/** Whether choosing another month would lose something the adult decided. */
export const wouldLoseByMonth = (answers: Answers): boolean => answers.decisions.size > 0;

/** Another tab has other tables, so what was said about the last one's is gone. */
export const chooseTab = (answers: Answers, tabId: number | null): Answers =>
  tabId === answers.tabId
    ? answers
    : { ...answers, ...NO_REVIEW, tabId, tab: null, tables: [], tablesChanged: false };

/** Whether choosing another tab would lose something the adult answered. */
export const wouldLoseByTab = (answers: Answers): boolean =>
  answers.tablesChanged || answers.decisions.size > 0;

/** The tab's cells, with the tables Homi finds in it and what they probably are. */
export const withTab = (answers: Answers, tab: SheetTab): Answers => ({
  ...answers,
  tab,
  tables: findTables(tab).map((table) => draftOf(table)),
  tablesChanged: false,
});

const draftOf = (table: FoundTable): TableDraft => ({
  firstColumn: table.firstColumn,
  lastColumn: table.lastColumn,
  titleRow: table.titleRow,
  ...suggestColumns(table),
});

const replace = (answers: Answers, index: number, table: TableDraft): Answers => ({
  ...answers,
  tables: answers.tables.map((each, at) => (at === index ? table : each)),
  tablesChanged: true,
});

/** Which columns only an expenses table has, and which only an income table. */
export const ROLES: Record<Exclude<TableKind, "skip">, readonly ColumnRole[]> = {
  expenses: ["amount", "category", "date", "description", "must"],
  income: ["label", "amount"],
};
const NEEDED: Record<Exclude<TableKind, "skip">, readonly ColumnRole[]> = {
  expenses: ["amount", "category"],
  income: ["label", "amount"],
};

/** Says what a table is. The columns that fit the new kind stay. */
export function chooseKind(answers: Answers, index: number, kind: TableKind): Answers {
  const table = answers.tables[index]!;
  const kept = Object.entries(table.columns).filter(
    ([role]) => kind === "skip" || ROLES[kind].includes(role as ColumnRole),
  );
  return replace(answers, index, { ...table, kind, columns: Object.fromEntries(kept) });
}

export function chooseColumn(
  answers: Answers,
  index: number,
  role: ColumnRole,
  column: number | null,
): Answers {
  const table = answers.tables[index]!;
  const columns = withoutAbsent({ ...table.columns, [role]: column ?? undefined });
  return replace(answers, index, { ...table, columns });
}

/** Corrects where a table is (AC-1.3). Its columns are then suggested again. */
export function correctShape(
  answers: Answers,
  index: number,
  change: Partial<TableShape>,
): Answers {
  const { firstColumn, lastColumn, titleRow, kind } = { ...answers.tables[index]!, ...change };
  const shape = {
    firstColumn,
    lastColumn: Math.max(firstColumn, lastColumn),
    titleRow,
  };
  const draft = draftOf(tableAt(answers.tab!, shape));
  const corrected = replace(answers, index, { ...draft, kind });
  // Suggested for another kind: only what fits stays.
  return kind === draft.kind ? corrected : chooseKind(corrected, index, kind);
}

export type TableProblem = { missing: ColumnRole[]; overlaps: number | null };

/** What a table still needs before it can be imported, or null. */
export function tableProblem(answers: Answers, index: number): TableProblem | null {
  const table = answers.tables[index]!;
  if (table.kind === "skip") return null;
  const missing = NEEDED[table.kind].filter((role) => table.columns[role] === undefined);
  // The same rows twice would be the same money twice.
  const overlaps = answers.tables.findIndex(
    (other, at) =>
      at < index &&
      other.kind !== "skip" &&
      other.firstColumn <= table.lastColumn &&
      table.firstColumn <= other.lastColumn,
  );
  return missing.length > 0 || overlaps !== -1
    ? { missing, overlaps: overlaps === -1 ? null : overlaps }
    : null;
}

export const tablesReady = (answers: Answers): boolean =>
  answers.tables.some((table) => table.kind !== "skip") &&
  answers.tables.every((_, index) => tableProblem(answers, index) === null);

/** The described tables with their rows, for reading. */
export const importTables = ({ tab, tables }: Answers): ImportTable[] =>
  tab === null
    ? []
    : tables.map((draft) => ({
        table: tableAt(tab, draft),
        kind: draft.kind,
        columns: draft.columns,
      }));

/** A column's letter as the sheet shows it: A, B … Z, AA. */
export function columnLetter(column: number): string {
  const last = String.fromCharCode(65 + (column % 26));
  return column < 26 ? last : columnLetter(Math.floor(column / 26) - 1) + last;
}

/**
 * The furthest step that can be shown with these answers; an address can ask
 * for any. With nothing to review, the preview comes instead (AC-3.9).
 */
export function stepShown(
  answers: Answers,
  asked: string | null,
  {
    namesLeft = null,
    toReview = null,
    undecided = null,
  }: {
    /** How many old names have no answer; null while it isn't known. */
    namesLeft?: number | null;
    /** How many rows Homi isn't sure about, decided or not; null before they're looked up. */
    toReview?: number | null;
    undecided?: number | null;
  } = {},
): Step {
  const wanted = Math.max(0, STEPS.indexOf(asked as Step));
  const done = [
    monthChosen(answers) !== null && answers.tab !== null,
    tablesReady(answers),
    namesLeft === 0 && toReview !== null,
    undecided === 0,
  ];
  const firstOpen = done.indexOf(false);
  const step = STEPS[firstOpen === -1 ? wanted : Math.min(wanted, firstOpen)]!;
  return step === "review" && toReview === 0 ? "preview" : step;
}
