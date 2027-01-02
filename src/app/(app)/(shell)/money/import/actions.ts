"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";

import { forgottenImportCookie } from "@/app/google/round-trip";
import { withUserTransaction } from "@/lib/db/transaction";
import { parseEnv } from "@/lib/env";
import { formatDate } from "@/lib/format";
import { cut, type ImportRepeats, type SheetTab } from "@/lib/sheet-import";
import {
  findImportRepeats,
  getImportAnswers,
  importMoney,
  isFinanceError,
  monthSchema,
  type FinanceErrorCode,
  type ImportAnswersAsked,
  type ImportLayout,
  type ImportMatch,
  type ImportInput,
  type ImportResult,
} from "@/modules/finance";
import { TabTooBigError } from "@/modules/google";

import { afterMoneyChange, moneyErrorOf } from "../money-server";
import { currentVisit, IMPORT_PATH, importAction, whyUnreadable } from "./import-server";
import { importHouse } from "./new/import-house";
import type { ImportHouse } from "./new/import-matches";

/**
 * The import's actions (spec 015; contracts/import.md). Behind the `finance`
 * and `import` switches, for adults. They run only when the adult taps
 * something; nothing here is scheduled or repeated.
 */

/** Why a tab couldn't be read: a key under "import.problems" in messages/*.json. */
export type ReadProblem = "ended" | "gone" | "unavailable" | "tooBig" | "otherFile";

const readTabSchema = z.object({ fileId: z.string().max(200), tabId: z.number().int().min(0) });

/**
 * Every cell of one tab of the chosen spreadsheet. The page says which
 * spreadsheet it's about: if another was chosen meanwhile, in another window,
 * its tabs must not be read as this one's.
 */
export async function readTabAction(
  input: z.input<typeof readTabSchema>,
): Promise<{ ok: true; tab: SheetTab } | { ok: false; problem: ReadProblem }> {
  const { member } = await importAction();
  const { fileId, tabId } = readTabSchema.parse(input);
  const visit = await currentVisit(member.id);
  if (!visit) return { ok: false, problem: "ended" };
  if (visit.fileId !== fileId) return { ok: false, problem: "otherFile" };
  try {
    return { ok: true, tab: await visit.reader.readTab(visit.accessToken, fileId, tabId) };
  } catch (error) {
    if (error instanceof TabTooBigError) return { ok: false, problem: "tooBig" };
    return { ok: false, problem: whyUnreadable(error) };
  }
}

/** What's in Homi in the chosen month (AC-3.7), and the day it was last imported (AC-1.5). */
export async function findRepeatsAction(
  month: string,
): Promise<{ repeats: ImportRepeats; lastImportedOn: string | null }> {
  const { user, house } = await importAction();
  const wanted = monthSchema.parse(month);
  const { expenses, incomes, lastImportedAt } = await withUserTransaction(user, (tx) =>
    findImportRepeats(tx, wanted),
  );
  return {
    repeats: { expenses, incomes },
    lastImportedOn: lastImportedAt ? formatDate(lastImportedAt, house.timeZone) : null,
  };
}

/**
 * What the house answered in earlier imports about these tables and old names
 * (AC-6.1, AC-6.2), with the house's categories and adults as they are now.
 */
export async function loadAnswersAction(
  asked: ImportAnswersAsked,
): Promise<{ layouts: ImportLayout[]; matches: ImportMatch[]; house: ImportHouse }> {
  const { user, member } = await importAction();
  return withUserTransaction(user, async (tx) => ({
    ...(await getImportAnswers(tx, asked)),
    house: await importHouse(tx, member.id),
  }));
}

/** What the page sends: everything but the spreadsheet's id, which comes from the cookie. */
export type ImportToSave = Omit<ImportInput, "spreadsheet"> & { fileId: string; name: string };
export type ImportAnswer =
  | { ok: true; result: ImportResult }
  /** Not read or saved: this browser has no access to that spreadsheet any more. */
  | { ok: false; problem: "ended" | "otherFile" }
  /** Refused by money's rules, so nothing was saved. */
  | { ok: false; error: FinanceErrorCode; categoryIds: string[] };

/**
 * Saves the previewed rows, all or none (AC-1.9). The page made the import's
 * id, so sending it again after a lost answer adds nothing.
 */
export async function importRowsAction(input: ImportToSave): Promise<ImportAnswer> {
  const { user, member } = await importAction();
  const visit = await currentVisit(member.id);
  if (!visit) return { ok: false, problem: "ended" };
  const { fileId, name, ...wanted } = input;
  if (visit.fileId !== fileId) return { ok: false, problem: "otherFile" };
  let result: ImportResult;
  try {
    result = await withUserTransaction(user, (tx) =>
      importMoney(tx, {
        ...wanted,
        // A name in Google can be longer than what the list of imports keeps.
        spreadsheet: { fileId: visit.fileId, name: cut(String(name).trim(), 200) || "–" },
      }),
    );
  } catch (error) {
    const categoryIds = isFinanceError(error) ? [...(error.categoryIds ?? [])] : [];
    return { ok: false, error: moneyErrorOf(error).code, categoryIds };
  }
  // Without refreshing this page: that reads the spreadsheet again, and if
  // Google doesn't answer just then, "imported" would turn into a problem.
  // Every other money page is read anew when it's opened.
  await afterMoneyChange({ refresh: false });
  return { ok: true, result };
}

/**
 * Ends the import, finished or not: Homi forgets its access to the spreadsheet
 * (AC-7.3). After an import it goes to the month that was filled.
 */
export async function leaveImportAction(month?: string | FormData): Promise<void> {
  await importAction();
  (await cookies()).set(forgottenImportCookie(parseEnv(process.env)));
  const filled = monthSchema.safeParse(month);
  redirect(filled.success ? `/money?month=${filled.data}` : IMPORT_PATH);
}
