import type { GroupKey } from "./groups";

/**
 * The suggested items of the "Shopping" setup step (spec 005, AC-7.1;
 * research R9; data-model.md "Suggested items for the setup step"), in the
 * order shown within their group. Each name is translated in
 * messages/*.json "setup.shopping.items"; the admin's language decides the
 * names that are saved.
 */
export type SuggestedItem = {
  key: string;
  group: GroupKey;
  /** Marked "not a must" (data-model.md: Bamba, Biscuits). */
  isNotMust?: boolean;
};

export const SUGGESTED_ITEMS = [
  { key: "cucumbers", group: "produce" },
  { key: "tomatoes", group: "produce" },
  { key: "onions", group: "produce" },
  { key: "potatoes", group: "produce" },
  { key: "carrots", group: "produce" },
  { key: "lemons", group: "produce" },
  { key: "bananas", group: "produce" },
  { key: "apples", group: "produce" },
  { key: "milk", group: "dairy" },
  { key: "cottageCheese", group: "dairy" },
  { key: "yellowCheese", group: "dairy" },
  { key: "whiteCheese", group: "dairy" },
  { key: "yogurt", group: "dairy" },
  { key: "butter", group: "dairy" },
  { key: "eggs", group: "dairy" },
  { key: "bread", group: "bakery" },
  { key: "pita", group: "bakery" },
  { key: "challah", group: "bakery" },
  { key: "chickenBreast", group: "meat_fish" },
  { key: "mincedMeat", group: "meat_fish" },
  { key: "schnitzel", group: "meat_fish" },
  { key: "rice", group: "pantry" },
  { key: "pasta", group: "pantry" },
  { key: "hummus", group: "pantry" },
  { key: "tahini", group: "pantry" },
  { key: "oliveOil", group: "pantry" },
  { key: "sugar", group: "pantry" },
  { key: "flour", group: "pantry" },
  { key: "coffee", group: "pantry" },
  { key: "tea", group: "pantry" },
  { key: "salt", group: "pantry" },
  { key: "cannedTuna", group: "pantry" },
  { key: "frozenVegetables", group: "frozen" },
  { key: "mineralWater", group: "drinks" },
  { key: "sodaWater", group: "drinks" },
  { key: "bamba", group: "snacks", isNotMust: true },
  { key: "biscuits", group: "snacks", isNotMust: true },
  { key: "toiletPaper", group: "cleaning" },
  { key: "dishSoap", group: "cleaning" },
  { key: "laundryDetergent", group: "cleaning" },
  { key: "paperTowels", group: "cleaning" },
  { key: "garbageBags", group: "cleaning" },
  { key: "shampoo", group: "personal_care" },
  { key: "toothpaste", group: "personal_care" },
  { key: "nappies", group: "baby" },
  { key: "wetWipes", group: "baby" },
] as const satisfies readonly SuggestedItem[];

/** A suggested item's message key. */
export type SuggestedItemKey = (typeof SUGGESTED_ITEMS)[number]["key"];
