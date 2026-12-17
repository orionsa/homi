import type { Transaction } from "@/lib/db/transaction";

import { listLists } from "./listLists";

/** A list with items on it, for Today (spec 008, AC-8.5). */
export type ListCount = {
  id: string;
  kind: "recurring" | "quick";
  /** The Supermarket list, shown as the translated "Supermarket". */
  isMain: boolean;
  /** Null on the main list and an unnamed quick list ("Quick list" and its date). */
  name: string | null;
  createdAt: Date;
  itemCount: number;
};

/**
 * Today's shopping section (spec 008, AC-8.5; research R13): each of the
 * house's current lists that has items, in the lists' own order, with how
 * many items are on it. Lists with nothing on them are left out.
 */
export async function listCurrentListCounts(tx: Transaction): Promise<ListCount[]> {
  const lists = await listLists(tx);
  return lists
    .filter((list) => list.itemCount > 0)
    .map(({ id, kind, isMain, name, createdAt, itemCount }) => ({
      id,
      kind,
      isMain,
      name,
      createdAt,
      itemCount,
    }));
}
