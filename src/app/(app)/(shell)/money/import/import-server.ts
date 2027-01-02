import "server-only";

import { cookies } from "next/headers";

import { IMPORT_COOKIE } from "@/app/google/round-trip";
import { parseEnv } from "@/lib/env";
import { log } from "@/lib/log";
import type { SpreadsheetTabs } from "@/lib/sheet-import/types";
import { GoogleCallError, googleSettings, openVisit, sheetReader } from "@/modules/google";

/**
 * What the import's pages share (spec 015). They only read the spreadsheet
 * the adult chose, through `sheetReader`; tests/boundaries/import-reads-only.test.ts
 * fails if anything here could change it (AC-7.5).
 */

export const IMPORT_PATH = "/money/import";

/** Whether this environment has the Google settings; without them nothing can be chosen. */
export const canChooseSpreadsheet = (): boolean => googleSettings(parseEnv(process.env)) !== null;

/**
 * The chosen spreadsheet's name and tabs, or why they can't be read:
 * - `none`: nothing was chosen, or this member's access has ended;
 * - `ended`: Google no longer lets Homi in (AC-7.3);
 * - `gone`: the spreadsheet was deleted;
 * - `unavailable`: Google didn't answer; trying again may work.
 */
export type ChosenSpreadsheet =
  ({ kind: "ok" } & SpreadsheetTabs) | { kind: "none" | "ended" | "gone" | "unavailable" };

const KIND = { access_lost: "ended", gone: "gone", temporary: "unavailable" } as const;

export async function readChosenSpreadsheet(memberId: string): Promise<ChosenSpreadsheet> {
  const settings = googleSettings(parseEnv(process.env));
  const value = (await cookies()).get(IMPORT_COOKIE)?.value;
  if (!settings || !value) return { kind: "none" };
  const visit = openVisit(value, { memberId, now: new Date() }, settings.tokenKey);
  if (!visit) return { kind: "none" };
  try {
    return {
      kind: "ok",
      ...(await sheetReader(settings).listTabs(visit.accessToken, visit.fileId)),
    };
  } catch (error) {
    if (!(error instanceof GoogleCallError)) throw error;
    log.warn("A spreadsheet to import couldn't be read", { code: error.code });
    return { kind: KIND[error.kind] };
  }
}
