/**
 * Which months a refund lowers (spec 003, research R3; AC-5.3).
 *
 * A refund never counts in the month it arrives: it lowers the months its
 * expense counts in. For an expense counted in one month, that month takes
 * the whole refund. For an expense spread over several months, each month
 * takes its share.
 *
 * The rule, in plain words:
 *
 *   1. Each month's share of the refunds is its part of the expense times the
 *      refunds, divided by the whole expense, rounded down to the agora.
 *   2. The agorot left over (fewer than the number of months) go one each to
 *      the months whose share was rounded down, earliest month first.
 *
 * A month's share can then never be more than what that month counts, so no
 * month ever goes below zero, and the shares always add up exactly to the
 * refunds. When everything is refunded, every month's share is exactly its
 * part.
 *
 * Worked examples:
 *
 * - A ₪3,000.00 flight counted in February, ₪3,000.00 refunded in April:
 *   February's share is ₪3,000.00; April is unchanged.
 * - ₪3.00 over 3 months (₪1.00 each), ₪2.00 refunded: each share is ₪0.66
 *   rounded down (₪1.98 in all); the 2 agorot left go to the first two
 *   months: ₪0.67, ₪0.67, ₪0.66. Each month finally costs ₪0.33, ₪0.33, ₪0.34.
 * - Electricity ₪900.01 over 2 months (₪450.01 and ₪450.00), ₪0.03 refunded:
 *   shares ₪0.01 and ₪0.01 rounded down, the agora left goes to the first
 *   month: ₪0.02 and ₪0.01.
 *
 * Why not put all the leftover in the first month, as splitting does? It can
 * go below zero: ₪0.03 over 3 months (₪0.01 each) with ₪0.02 refunded gives
 * shares of ₪0.00 rounded down, and both leftover agorot in the first month
 * would refund ₪0.02 of a ₪0.01 month. One agora per month never can.
 *
 * @param monthAmounts the expense's parts, month by month in order (they add
 *   up to the expense, as `splitOverMonths` makes them)
 * @param refunded the expense's refunds added up, at most the expense
 * @returns each month's share of the refunds, in the same order
 */
export function refundShares(monthAmounts: readonly number[], refunded: number): number[] {
  if (monthAmounts.length === 0) throw new RangeError("refundShares expects at least one month");
  for (const amount of monthAmounts) {
    if (!Number.isSafeInteger(amount) || amount < 0) {
      throw new RangeError("refundShares expects whole numbers of agorot, zero or more");
    }
  }
  const total = monthAmounts.reduce((sum, amount) => sum + amount, 0);
  if (!Number.isSafeInteger(refunded) || refunded < 0 || refunded > total) {
    throw new RangeError("refundShares expects refunds between zero and the expense");
  }
  if (refunded === 0) return monthAmounts.map(() => 0);

  // Step 1: each month's share rounded down. The product can pass what a
  // JavaScript number holds exactly (₪9,999,999.99 × ₪9,999,999.99 in
  // agorot), so it's worked out with whole-number BigInt arithmetic.
  const bigTotal = BigInt(total);
  const bigRefunded = BigInt(refunded);
  const shares = monthAmounts.map((amount) => Number((bigRefunded * BigInt(amount)) / bigTotal));
  const roundedDown = monthAmounts.map(
    (amount) => (bigRefunded * BigInt(amount)) % bigTotal !== 0n,
  );

  // Step 2: the agorot left over, one each to the months rounded down,
  // earliest first. There are always enough such months: the leftover is the
  // sum of the parts that were cut off, each less than one agora.
  let leftover = refunded - shares.reduce((sum, share) => sum + share, 0);
  for (let index = 0; leftover > 0 && index < shares.length; index++) {
    if (roundedDown[index]) {
      shares[index] = (shares[index] ?? 0) + 1;
      leftover -= 1;
    }
  }
  return shares;
}
