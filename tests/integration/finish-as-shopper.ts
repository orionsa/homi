import { ZodError } from "zod";

import type { Transaction } from "@/lib/db/transaction";
import { finishTrip, isShoppingError, setGoing } from "@/modules/shopping";

/**
 * Finishes a trip the way the app does since spec 005's round 1 of manual
 * tests (AC-2.4): the caller taps "I'm going shopping" first, then finishes.
 * A refusal of "going" (a finished trip, another house's, someone else
 * going, a bad id) is left to `finishTrip`, whose own refusal is what the
 * test checks. Only `finishTrip` itself is tested for the "not-going" rule.
 */
export async function finishAsShopper(
  tx: Transaction,
  input: Record<string, unknown>,
): ReturnType<typeof finishTrip> {
  try {
    await setGoing(tx, input.tripId, true);
  } catch (error) {
    // These are refused before anything is written, so the transaction goes on.
    if (!isShoppingError(error) && !(error instanceof ZodError)) throw error;
  }
  return finishTrip(tx, input);
}
