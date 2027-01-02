"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";

import { forgottenImportCookie } from "@/app/google/round-trip";
import { withUserTransaction } from "@/lib/db/transaction";
import { parseEnv } from "@/lib/env";
import { formatDate } from "@/lib/format";
import type { ImportRepeats, SheetTab } from "@/lib/sheet-import";
import { findImportRepeats, monthSchema } from "@/modules/finance";
import { TabTooBigError } from "@/modules/google";

import { currentVisit, IMPORT_PATH, importAction, whyUnreadable } from "./import-server";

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

/** Leaves the import: Homi forgets its access to the spreadsheet, and nothing was saved (AC-7.3). */
export async function leaveImportAction(): Promise<void> {
  await importAction();
  (await cookies()).set(forgottenImportCookie(parseEnv(process.env)));
  redirect(IMPORT_PATH);
}
