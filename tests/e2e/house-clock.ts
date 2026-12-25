// Days and times on a test house's clocks (Asia/Jerusalem), for things made relative to today.

/** A day on Israel's clocks, `days` from today: "YYYY-MM-DD". */
export function dayIn(days: number): string {
  const at = new Date(Date.now() + days * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(at);
}

/** An instant today on Israel's clocks at `time` ("HH:MM"), as UTC ISO text. */
export function todayAt(time: string): string {
  const day = dayIn(0);
  // Israel is UTC+2 or +3: try both and keep the one that reads back right.
  for (const offset of ["+02:00", "+03:00"]) {
    const at = new Date(`${day}T${time}:00${offset}`);
    const back = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Jerusalem",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(at);
    if (back === time) return at.toISOString();
  }
  throw new Error(`No ${time} today in Israel`);
}
