/**
 * A member's initials for their avatar: the first letter of the first and the
 * last word of their name, so "דנה כהן" gives "דכ" and "Sam Lee" gives "SL".
 * A one-word name gives one letter. Latin letters are capitalised; Hebrew has
 * no capitals. Works on whole characters, so emoji and accented letters
 * aren't cut in half.
 */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = words[0];
  if (!first) return "";
  const last = words.length > 1 ? words[words.length - 1] : undefined;
  return [first, last]
    .filter((word): word is string => word !== undefined)
    .map((word) => firstCharacter(word).toLocaleUpperCase())
    .join("");
}

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

function firstCharacter(word: string): string {
  return graphemes.segment(word)[Symbol.iterator]().next().value?.segment ?? "";
}
