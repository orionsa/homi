import type { GroupKey } from "@/modules/shopping";
import type { ShoppingItemPerson } from "@/ui";

/** An item as the list page shows it (spec 005, T008). */
export type ShownItem = {
  id: string;
  name: string;
  group: GroupKey;
  quantity: string | null;
  note: string | null;
  isNotMust: boolean;
  carriedOver: boolean;
  /** In the cart (shopping mode, AC-2.2). */
  checked: boolean;
  addedBy?: ShoppingItemPerson;
};

/** A group's heading and its items, in the fixed order (AC-3.3). */
export type ShownGroup = { group: GroupKey; name: string; items: ShownItem[] };
