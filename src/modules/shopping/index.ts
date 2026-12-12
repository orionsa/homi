// The shopping module: the house's shopping lists (spec 005,
// contracts/shopping-module.md). Other code imports only from here
// ("@/modules/shopping").
export { setUpHouseShopping } from "./commands/setUpHouseShopping";
export {
  isShoppingError,
  SHOPPING_ERROR_CODES,
  ShoppingError,
  type ShoppingErrorCode,
} from "./errors";
export { DEFAULT_GROUP, GROUP_KEYS, groupOrder, isGroupKey, type GroupKey } from "./groups";
export { nameKey, normalizeName } from "./names";
