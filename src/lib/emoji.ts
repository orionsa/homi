/**
 * The house emoji (spec 002, research R12): exactly one emoji, as people
 * see it. One "grapheme" can be several characters (a flag, a family, a skin
 * tone), so it's counted with Intl.Segmenter, as the phone draws it. The
 * database also caps it at 16 characters (identity.houses.emoji).
 */

const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** Whether `text` is one emoji and nothing else. */
export function isSingleEmoji(text: string): boolean {
  const value = text.trim();
  if (value.length === 0 || value.length > 16 || value !== text) return false;
  const graphemes = [...segmenter.segment(value)];
  return graphemes.length === 1 && /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(value);
}

/** 24 suggested house emojis, for the emoji picker (the picker shows them in rows of six). */
// prettier-ignore
export const HOUSE_EMOJIS = [
  "🏠", "🏡", "🏘️", "🏰", "🏕️", "🌳", "🌻", "🌵",
  "🌊", "⛰️", "🌙", "☀️", "⭐", "❤️", "🧡", "💚",
  "💙", "💜", "🐶", "🐱", "🐟", "🦋", "🍋", "☕",
] as const;
