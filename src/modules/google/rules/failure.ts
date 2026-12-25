/**
 * What a refresh that didn't work means (spec 011, research R9's table;
 * AC-4.1–4.3). Pure: what to save is the answer, saving it is the caller's.
 */

/**
 * What went wrong with Google, sorted by what can be done about it:
 * - `access_lost`: the adult withdrew Homi's access; only they can give it again;
 * - `gone`: the spreadsheet was deleted or moved to the trash;
 * - `temporary`: Google was busy, slow or unreachable; the next night may work.
 */
export type GoogleFailure = "access_lost" | "gone" | "temporary";

/** The third failed night in a row tells the adult (AC-4.3). */
export const NIGHTS_BEFORE_TELLING = 3;

export type AfterFailure = {
  /** For `spreadsheets.last_result` and the run's result. */
  result: "access_lost" | "gone" | "temporary_failure";
  /** Turn "Keep it up to date" off, since trying again can't help. */
  stop: boolean;
  /** Forget the access as well: the connection ends and its token is emptied. */
  endConnection: boolean;
  /** For `spreadsheets.failed_nights`. */
  failedNights: number;
  /** Tell the adult. Once: a stopped copy isn't tried again, and only the third night counts. */
  notify: boolean;
};

/** `failedNights` is how many nights in a row had already failed before this one. */
export function afterFailure(failure: GoogleFailure, failedNights: number): AfterFailure {
  if (failure === "temporary") {
    return {
      result: "temporary_failure",
      stop: false,
      endConnection: false,
      // Counting stops at three; it goes back to zero after a success.
      failedNights: Math.min(failedNights + 1, NIGHTS_BEFORE_TELLING),
      notify: failedNights + 1 === NIGHTS_BEFORE_TELLING,
    };
  }
  return {
    result: failure,
    stop: true,
    endConnection: failure === "access_lost",
    failedNights,
    notify: true,
  };
}
