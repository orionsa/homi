/**
 * Splitting an amount over months (spec 003, research R2; AC-3.4, FR-007).
 *
 * The rule, in plain words:
 *
 *   Every month gets the amount divided by the number of months, rounded
 *   down to the agora. The agorot left over (fewer than the number of months)
 *   all go to the first month.
 *
 * So the months always add up exactly to the amount, and the first month is
 * the largest by at most a few agorot.
 *
 * Worked examples:
 *
 * - ₪840.00 over 2 months: ₪420.00 and ₪420.00.
 * - ₪1,000.01 over 3 months: ₪333.35, ₪333.33, ₪333.33
 *   (₪333.33 each, and the 2 agorot left go to the first month).
 * - ₪0.01 over 2 months: ₪0.01 and ₪0.00.
 * - ₪1,200.00 over 12 months: ₪100.00 every month.
 *
 * Used everywhere an amount covers several months: a spread bill's payment,
 * its estimates and its expected amounts.
 */
export function splitOverMonths(amount: number, months: number): number[] {
  if (!Number.isSafeInteger(amount) || amount < 0) {
    throw new RangeError("splitOverMonths expects a whole number of agorot, zero or more");
  }
  if (!Number.isSafeInteger(months) || months < 1) {
    throw new RangeError("splitOverMonths expects at least one month");
  }
  const each = Math.floor(amount / months);
  const leftover = amount - each * months;
  return Array.from({ length: months }, (_, index) => (index === 0 ? each + leftover : each));
}
