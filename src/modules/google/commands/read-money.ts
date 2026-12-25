import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { monthOf, todayIn } from "@/lib/months";
import { getFirstMonth, getMonthsForExport } from "@/modules/finance";
import type { CurrentMember, Language } from "@/modules/identity";

import { GoogleError } from "../errors";
import { exportRange, type ExportRange } from "../rules/export-range";
import { buildWorkbook, type Workbook } from "../rules/workbook";
import { sheetLabels } from "../sheet-labels";

/** Everything a write to Google needs, all from the same moment. */
export type MoneySource = {
  memberId: string;
  connectionId: string;
  /** The adult's own token, still encrypted. */
  secret: Buffer;
  updatedAt: Date;
  workbook: Workbook;
  months: number;
};

/**
 * The house's money as a workbook, read as the adult (research R7), with
 * their own active connection and its token. For a snapshot transaction, so
 * a month's rows and its totals agree.
 */
export async function readMoney(
  tx: Transaction,
  { member, house }: CurrentMember,
  options: { now: Date; language: Language; keepUpToDate: boolean },
): Promise<MoneySource> {
  const connection = await activeConnection(tx, member.id);
  // The caller's own token, through the one function that gives it.
  const { rows } = await sql<{ secret: Buffer | null }>`
    select google.my_drive_token() as secret`.execute(tx);
  const secret = rows[0]?.secret;
  if (!connection || !secret) throw new GoogleError("not_connected");

  const { now, language, keepUpToDate } = options;
  const money = await getMonthsForExport(tx, { to: monthOf(todayIn(house.timeZone, now)) });
  const workbook = buildWorkbook(
    { house, madeBy: member.displayName, updatedAt: now, keepUpToDate, money },
    language,
    sheetLabels(language),
  );
  return {
    memberId: member.id,
    connectionId: connection.id,
    secret,
    updatedAt: now,
    workbook,
    months: money.months.length,
  };
}

export async function moneyRange(
  tx: Transaction,
  timeZone: string,
  now: Date,
): Promise<ExportRange> {
  return exportRange(await getFirstMonth(tx), monthOf(todayIn(timeZone, now)));
}

export function activeConnection(tx: Transaction, memberId: string) {
  return tx
    .selectFrom("google.drive_connections")
    .select("id")
    .where("member_id", "=", memberId)
    .where("ended_at", "is", null)
    .where("deleted_at", "is", null)
    .executeTakeFirst();
}
