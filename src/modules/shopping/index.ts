// The shopping module: the house's shopping lists (spec 005,
// contracts/shopping-module.md). Other code imports only from here
// ("@/modules/shopping").
export { addItem, type AddedItem } from "./commands/addItem";
export { finishTrip, type FinishedTrip } from "./commands/finishTrip";
export { removeItem, restoreItem } from "./commands/removeItem";
export { setChecked } from "./commands/setChecked";
export { setUpHouseShopping } from "./commands/setUpHouseShopping";
export { updateItem } from "./commands/updateItem";
export type { TripItem } from "./items";
export { getCurrentTrip, type CurrentTrip, type ShownItem } from "./queries/getCurrentTrip";
export { listLists, type ListSummary } from "./queries/listLists";
export { SUGGEST_FROM, suggestItems, type Suggestion } from "./queries/suggestItems";
export {
  isShoppingError,
  SHOPPING_ERROR_CODES,
  ShoppingError,
  type ShoppingErrorCode,
} from "./errors";
export { DEFAULT_GROUP, GROUP_KEYS, groupOrder, isGroupKey, type GroupKey } from "./groups";
export { nameKey, normalizeName } from "./names";
export {
  addItemSchema,
  finishTripSchema,
  updateItemSchema,
  type AddItemInput,
  type FinishTripInput,
  type UpdateItemInput,
} from "./schemas";
