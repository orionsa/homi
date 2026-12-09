import "server-only";

import type { Transaction } from "@/lib/db/transaction";
import { parseEnv, type Env } from "@/lib/env";
import { readReleaseSwitch } from "@/lib/release";
import { addDueIncomeForAllHouses } from "@/modules/finance";

/**
 * The `finance-income` job (spec 003, AC-4.2, AC-9.5; research R8): every
 * hour, at minute 5, it adds each house's recurring income entries that are
 * due and missing, so a new month's income appears within an hour of
 * midnight in the house's time zone. Running it again adds nothing; missed
 * runs catch up.
 *
 * In production it does nothing while the `finance` switch is off.
 */
export function financeIncomeJob(
  homiEnv: () => Env["HOMI_ENV"] = () => parseEnv(process.env).HOMI_ENV,
) {
  return async (tx: Transaction): Promise<void> => {
    if (homiEnv() === "production" && !(await readReleaseSwitch(tx, "finance"))) return;
    await addDueIncomeForAllHouses(tx);
  };
}

export const financeIncome = financeIncomeJob();
