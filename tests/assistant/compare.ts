/**
 * Whether what Homi would do after a real AI's reading is right (spec 016,
 * SC-001): the same things, days, times, people, lists, quantities and amounts.
 * Words that only people read (titles, descriptions, an item's exact form) may
 * differ, as long as they're there.
 */
export function isRight(
  expected: string[],
  got: string[],
  otherCategories: string[] = [],
): boolean {
  const wanted = expected.map((line) => comparable(line));
  const given = got.map((line) => comparable(line));
  return (
    wanted.length === given.length &&
    wanted.every((line) => {
      const ways = [line, ...otherCategories.map((category) => withCategory(line, category))];
      const at = given.findIndex((each) => ways.includes(each));
      if (at < 0) return false;
      given.splice(at, 1);
      return true;
    })
  );
}

function comparable(line: string): string {
  if (line.startsWith("note ")) return line.startsWith("note cannot") ? "note cannot" : line;
  const at = line.indexOf(": ");
  const [facts, words] = at < 0 ? [line, ""] : [line.slice(0, at), line.slice(at + 2)];
  if (facts.includes("items ")) {
    // How many items, and how many of each.
    const counts = words.split(", ").map((item) => /\s(\d{1,3})$/.exec(item)?.[1] ?? "1");
    return `${facts}: ${counts.sort().join(" ")}`;
  }
  return `${facts}: ${words.trim() === "" ? "nothing" : "words"}`;
}

const withCategory = (line: string, category: string) =>
  line.replace(/(expense \S+) \S+/, `$1 ${category}`);

/** An amount that was saved without being asked about and isn't the message's own: never allowed. */
export function wrongAmounts(expected: string[], got: string[]): string[] {
  const amounts = (lines: string[]) =>
    lines.flatMap((line) => /^expense (\S+)/.exec(line)?.[1] ?? []);
  const right = amounts(expected);
  return amounts(got).filter((amount) => !right.includes(amount));
}
