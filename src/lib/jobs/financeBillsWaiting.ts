import "server-only";

import type { Transaction } from "@/lib/db/transaction";
import { parseEnv, type Env } from "@/lib/env";
import { readReleaseSwitch } from "@/lib/release";
import { localDayAndTime } from "@/lib/zoned-time";
import { listBillPeriodsStartingToWait } from "@/modules/finance";
import { listAdults, listHousesForJobs } from "@/modules/identity";
import { enqueue } from "@/modules/notifications";

/** From when on a payment date every adult hears of it, on the house's clocks (research R9). */
export const BILLS_FROM = "09:00";

/**
 * The `finance-bills-waiting` job (spec 008, AC-3.6; research R9, R11):
 * every hour at minute 25, from 09:00 house time on a bill's payment date,
 * every adult gets "Bill waiting", once per payment (`bill:<id>:<month>`):
 * "Paid" on a fixed bill, "Enter amount" on a variable one, opening the
 * payment's page. Running it again adds nothing.
 *
 * In production it does nothing while `finance` or `notifications` is off.
 */
export function financeBillsWaitingJob(
  homiEnv: () => Env["HOMI_ENV"] = () => parseEnv(process.env).HOMI_ENV,
  clock: () => Date = () => new Date(),
) {
  return async (tx: Transaction): Promise<void> => {
    if (homiEnv() === "production") {
      if (!(await readReleaseSwitch(tx, "finance"))) return;
      if (!(await readReleaseSwitch(tx, "notifications"))) return;
    }
    const now = clock();
    for (const house of await listHousesForJobs(tx)) {
      const here = localDayAndTime(now, house.timeZone);
      if (here.time < BILLS_FROM) continue;
      const periods = await listBillPeriodsStartingToWait(tx, house.id, here.day);
      if (periods.length === 0) continue;
      const adults = await listAdults(tx, house.id);
      for (const period of periods) {
        await enqueue(
          tx,
          {
            houseId: house.id,
            recipients: adults,
            actorMemberId: null,
            type: "bill_waiting",
            subject: { type: "bill_period", id: `${period.billId}:${period.dueMonth}` },
            params: { bill: period.name, amountAgorot: period.isFixed ? period.amount : null },
            link: `/money/bills/${period.billId}/${period.dueMonth}`,
            actions: [period.isFixed ? "paid" : "enter_amount"],
            dedupeKey: `bill:${period.billId}:${period.dueMonth}`,
          },
          now,
        );
      }
    }
  };
}

export const financeBillsWaiting = financeBillsWaitingJob();
