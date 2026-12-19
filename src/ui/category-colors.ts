import { memberColorBackground, type MemberColor } from "./member-colors";

/**
 * The 24 category colours (decision #91): the 12 member colours, then 12
 * lighter ones (src/ui/tokens.css), so each of a house's categories (at most
 * 24) has a colour of its own and the pie charts tell them apart. The number
 * is stored in finance.categories.color, unique in each house (migration 0033).
 */
export const categoryColors = [
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24,
] as const;
export type CategoryColor = (typeof categoryColors)[number];

export function isCategoryColor(value: unknown): value is CategoryColor {
  return typeof value === "number" && (categoryColors as readonly number[]).includes(value);
}

/**
 * The Tailwind background class for each category colour, written out in
 * full because Tailwind only generates classes it finds spelt out.
 */
export const categoryColorBackground: Record<CategoryColor, string> = {
  ...(memberColorBackground as Record<MemberColor, string>),
  13: "bg-category-13",
  14: "bg-category-14",
  15: "bg-category-15",
  16: "bg-category-16",
  17: "bg-category-17",
  18: "bg-category-18",
  19: "bg-category-19",
  20: "bg-category-20",
  21: "bg-category-21",
  22: "bg-category-22",
  23: "bg-category-23",
  24: "bg-category-24",
};

/** The CSS colour of a category colour. */
export function categoryColorValue(color: CategoryColor): string {
  return color <= 12 ? `var(--member-${color})` : `var(--category-${color})`;
}
