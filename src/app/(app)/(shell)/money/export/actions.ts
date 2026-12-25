"use server";

import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";

import { getDb } from "@/lib/db/client";
import { withUserTransaction } from "@/lib/db/transaction";
import { parseEnv } from "@/lib/env";
import { isReleased } from "@/lib/release";
import {
  disconnectDrive,
  googleSettings,
  httpGoogleClient,
  isGoogleError,
  runExport,
  setKeepUpToDate,
  startExport,
} from "@/modules/google";

import { moneyAction } from "../money-server";

/**
 * The export screen's actions (spec 011; contracts/routes.md). Behind the
 * `finance` and `export` switches, and "page not found" without the Google
 * settings.
 */

const PATH = "/money/export";

/**
 * "Export now" (AC-1.4): saves the run and answers at once. The work goes on
 * after the response (research R8), so the adult can leave the screen; the
 * page's time limit covers it. A refusal, such as an export already going,
 * needs no message of its own: the screen, drawn again, shows why.
 */
export async function exportNowAction(): Promise<void> {
  const user = await moneyAction(PATH);
  if (!(await isReleased("export"))) notFound();
  const settings = googleSettings(parseEnv(process.env));
  if (!settings) notFound();
  try {
    const runId = await withUserTransaction(user, startExport);
    after(() => runExport(getDb(), runId, user, httpGoogleClient(settings), settings.tokenKey));
  } catch (error) {
    if (!isGoogleError(error)) throw error;
  }
  revalidatePath(PATH);
}

/**
 * "Keep it up to date" on or off (AC-3.1, AC-3.5), for the latest
 * spreadsheet. A refusal, such as an account disconnected in another tab,
 * needs no message of its own: the screen, drawn again, shows how it is.
 */
export async function keepUpToDateAction(on: boolean): Promise<void> {
  const user = await moneyAction(PATH);
  if (!(await isReleased("export"))) notFound();
  const wanted = z.boolean().parse(on);
  try {
    await withUserTransaction(user, (tx) => setKeepUpToDate(tx, wanted));
  } catch (error) {
    if (!isGoogleError(error)) throw error;
  }
  revalidatePath(PATH);
}

/** "Disconnect Google Drive", once the adult said yes (AC-6.5). */
export async function disconnectDriveAction(): Promise<void> {
  const user = await moneyAction(PATH);
  if (!(await isReleased("export"))) notFound();
  await withUserTransaction(user, disconnectDrive);
  revalidatePath(PATH);
}
