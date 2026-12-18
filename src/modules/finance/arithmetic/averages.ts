/**
 * A monthly average in whole agorot (spec 009, research R14, R16): `total`
 * divided by `months`, rounded to the nearest agora (a half rounds up), or
 * null when there are no months to average over. Integer arithmetic only.
 */
export function monthlyAverage(total: number, months: number): number | null {
  if (months === 0) return null;
  if (!Number.isSafeInteger(total) || total < 0 || !Number.isSafeInteger(months) || months < 0) {
    throw new RangeError("monthlyAverage expects whole agorot and a whole number of months");
  }
  const twice = total * 2 + months;
  return (twice - (twice % (months * 2))) / (months * 2);
}
