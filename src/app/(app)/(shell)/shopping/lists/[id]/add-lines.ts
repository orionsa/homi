import { itemLines, readLine } from "@/lib/item-lines";

/** What the add field does to its own text (spec 014, AC-1.7, AC-3.4, AC-3.5). */

/**
 * A line's name replaced by the suggestion picked for it; its quantity stays.
 * The quantity goes last, where a number always counts as one, whatever
 * numbers the name has ("7 up 2").
 */
export function completeLine(text: string, line: number, name: string): string {
  const lines = text.split("\n");
  const { quantity } = readLine(itemLines(lines[line] ?? "")[0] ?? "");
  lines[line] = quantity === null ? name : `${name} ${quantity}`;
  return lines.join("\n");
}

/** What's still in the field once `sent` is saved: only the lines typed or changed since. */
export function linesLeft(now: string, sent: string): string {
  if (now === sent) return "";
  const saved = sent.split("\n");
  const left = now.split("\n").filter((line) => {
    const at = saved.indexOf(line);
    if (at === -1) return true;
    saved.splice(at, 1);
    return false;
  });
  return left.join("\n");
}

/** The start of a line that's too long: enough to find it. */
export function shortened(line: string): string {
  const characters = [...line];
  return characters.length <= 40 ? line : `${characters.slice(0, 40).join("")}…`;
}
