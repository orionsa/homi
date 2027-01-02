"use server";

import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";

import { forgottenImportCookie } from "@/app/google/round-trip";
import { parseEnv } from "@/lib/env";
import { isReleased } from "@/lib/release";

import { moneyAction } from "../money-server";
import { IMPORT_PATH } from "./import-server";

/** The import's actions (spec 015; contracts/import.md). Behind the `finance` and `import` switches. */

/** Leaves the import: Homi forgets its access to the spreadsheet, and nothing was saved (AC-7.3). */
export async function leaveImportAction(): Promise<void> {
  await moneyAction(IMPORT_PATH);
  if (!(await isReleased("import"))) notFound();
  (await cookies()).set(forgottenImportCookie(parseEnv(process.env)));
  redirect(IMPORT_PATH);
}
