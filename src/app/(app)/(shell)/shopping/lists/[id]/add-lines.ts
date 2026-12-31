import { itemLines, readLine } from "@/lib/item-lines";

/** What the add field does to its own text (spec 014, AC-1.7, AC-3.4, AC-3.5). */

/**
 * How many a line asks for, when `name` is the suggestion picked for it. If
 * the name has the whole line in it, the line's number is part of the name
 * ("7 up" for "7 up"), not how many (AC-1.5); in "2 up" it is how many.
 */
export function quantityBeside(line: string, name: string): string | null {
  const typed = itemLines(line)[0] ?? "";
  if (name.toLocaleLowerCase().includes(typed.toLocaleLowerCase())) return null;
  return readLine(typed).quantity;
}

/**
 * A line's name replaced by the suggestion picked for it; its quantity stays.
 * The quantity goes last, where a number always counts as one, whatever
 * numbers the name has ("7 up 2").
 */
export function completeLine(text: string, line: number, name: string): string {
  const lines = text.split("\n");
  const quantity = quantityBeside(lines[line] ?? "", name);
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
