"use server";

import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import { after } from "next/server";

import { getDb } from "@/lib/db/client";
import { withUserTransaction } from "@/lib/db/transaction";
import { parseEnv } from "@/lib/env";
import { isReleased } from "@/lib/release";
import {
  googleSettings,
  httpGoogleClient,
  isGoogleError,
  runExport,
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
