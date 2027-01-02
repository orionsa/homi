// The shopping module: the house's shopping lists (spec 005,
// contracts/shopping-module.md). Other code imports only from here
// ("@/modules/shopping").
export { addItem, type AddedItem } from "./commands/addItem";
export { addItems, type AddedItems } from "./commands/addItems";
export { createQuickList } from "./commands/createQuickList";
export { finishTrip, type FinishedTrip } from "./commands/finishTrip";
export {
  createList,
  deleteList,
  moveList,
  moveListsToCategory,
  reorderLists,
  restoreList,
  updateList,
} from "./commands/lists";
export {
  moveRegularItem,
  removeRegularItem,
  reorderRegularItems,
  saveRegularItem,
} from "./commands/regularItems";
export { removeItem, restoreItem } from "./commands/removeItem";
export { restoreQuantity } from "./commands/restoreQuantity";
export { saveShoppingSetup } from "./commands/saveShoppingSetup";
export { setChecked } from "./commands/setChecked";
export { setUpHouseShopping } from "./commands/setUpHouseShopping";
export { updateItem } from "./commands/updateItem";
export type { TripItem } from "./items";
export { getCurrentTrip, type CurrentTrip, type ShownItem } from "./queries/getCurrentTrip";
export { getItems, type FoundItem } from "./queries/getItems";
export { isItemUntouched } from "./queries/isItemUntouched";
export { getListSettings, type ListSettings, type RegularItem } from "./queries/getListSettings";
export { listDeleted, type DeletedList } from "./queries/listDeleted";
export { listEnded } from "./queries/listEnded";
export { goingShopping, type GoingShopping } from "./queries/goingShopping";
export { setGoing } from "./commands/setGoing";
export { getTrip, type TripDetails } from "./queries/getTrip";
export { getTripState, type TripState } from "./queries/getTripState";
export { listTrips, TRIPS_PER_PAGE, type TripAmount, type TripSummary } from "./queries/listTrips";
export { listCurrentListCounts, type ListCount } from "./queries/listCurrentListCounts";
export { listLists, type ListSummary } from "./queries/listLists";
export { historyLists, type HistoryList } from "./queries/historyLists";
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
  addItemsSchema,
  createListSchema,
  createQuickListSchema,
  finishTripSchema,
  saveRegularItemSchema,
  updateListSchema,
  MAX_LINES,
  updateItemSchema,
  type AddItemInput,
  type AddItemsInput,
  type CreateListInput,
  type CreateQuickListInput,
  type FinishTripInput,
  type SaveRegularItemInput,
  type SaveShoppingSetupInput,
  type UpdateListInput,
  type UpdateItemInput,
} from "./schemas";
export { SUGGESTED_ITEMS, type SuggestedItem, type SuggestedItemKey } from "./suggested-items";
