/**
 * Today and months in Israel, as the app works them out (spec 003), for the
 * money end-to-end tests. Plain calendar arithmetic on "YYYY-MM" strings.
 */
export function todayInIsrael(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jerusalem",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export const thisMonth = (): string => todayInIsrael().slice(0, 7);

export function addMonths(month: string, count: number): string {
  const [year, number] = month.split("-").map(Number) as [number, number];
  const index = year * 12 + (number - 1) + count;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/** "02/03/2027", as the app shows a day. */
export const shown = (day: string): string => day.split("-").reverse().join("/");
