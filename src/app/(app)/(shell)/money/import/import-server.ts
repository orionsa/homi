import "server-only";

import { cookies } from "next/headers";
import { notFound } from "next/navigation";

import { IMPORT_COOKIE } from "@/app/google/round-trip";
import { parseEnv } from "@/lib/env";
import { getMembership } from "@/lib/auth";
import { log } from "@/lib/log";
import { isReleased } from "@/lib/release";
import type { SpreadsheetTabs } from "@/lib/sheet-import/types";
import { GoogleCallError, googleSettings, openVisit, sheetReader } from "@/modules/google";

import { moneyAction } from "../money-server";

/**
 * What the import's pages share (spec 015). They only read the spreadsheet
 * the adult chose, through `sheetReader`; tests/boundaries/import-reads-only.test.ts
 * fails if anything here could change it (AC-7.5).
 */

export const IMPORT_PATH = "/money/import";

/** Whether this environment has the Google settings; without them nothing can be chosen. */
export const canChooseSpreadsheet = (): boolean => googleSettings(parseEnv(process.env)) !== null;

/** For an import action: the switches, then the signed-in adult. Anyone else gets "not found" (AC-7.1). */
export async function importAction() {
  const user = await moneyAction(IMPORT_PATH);
  if (!(await isReleased("import"))) notFound();
  const current = await getMembership();
  if (!current || current.member.role === "kid") notFound();
  return { user, ...current };
}

/** The member's access to the spreadsheet they chose, or null when there's none or it has ended. */
export async function currentVisit(memberId: string) {
  const settings = googleSettings(parseEnv(process.env));
  const value = (await cookies()).get(IMPORT_COOKIE)?.value;
  const visit =
    settings && value ? openVisit(value, { memberId, now: new Date() }, settings.tokenKey) : null;
  return visit && settings ? { ...visit, reader: sheetReader(settings) } : null;
}

/**
 * The chosen spreadsheet's name and tabs, or why they can't be read:
 * - `none`: nothing was chosen, or this member's access has ended;
 * - `ended`: Google no longer lets Homi in (AC-7.3);
 * - `gone`: the spreadsheet was deleted;
 * - `unavailable`: Google didn't answer; trying again may work.
 */
export type ChosenSpreadsheet =
  | ({ kind: "ok"; fileId: string } & SpreadsheetTabs)
  | { kind: "none" | "ended" | "gone" | "unavailable" };

const KIND = { access_lost: "ended", gone: "gone", temporary: "unavailable" } as const;

/** Why Google refused, in the import's own words; anything else is a real fault, thrown on. */
export function whyUnreadable(error: unknown): "ended" | "gone" | "unavailable" {
  if (!(error instanceof GoogleCallError)) throw error;
  log.warn("A spreadsheet to import couldn't be read", { code: error.code });
  return KIND[error.kind];
}

export async function readChosenSpreadsheet(memberId: string): Promise<ChosenSpreadsheet> {
  const visit = await currentVisit(memberId);
  if (!visit) return { kind: "none" };
  const { accessToken, fileId, reader } = visit;
  try {
    return { kind: "ok", fileId, ...(await reader.listTabs(accessToken, fileId)) };
  } catch (error) {
    return { kind: whyUnreadable(error) };
  }
}
