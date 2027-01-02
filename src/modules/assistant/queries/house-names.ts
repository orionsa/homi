import { formatDate } from "@/lib/format";
import type { Transaction } from "@/lib/db/transaction";
import { listCategories, listStores } from "@/modules/finance";
import { listMembers, type CurrentMember } from "@/modules/identity";
import { listLists } from "@/modules/shopping";

import type { HouseNames } from "../rules/house-names";
import { wordsIn } from "../rules/words";

/**
 * The house's names, as they are now (spec 016, AC-5.6; edge cases): a new
 * member, category or list can be named from the next message on. In the
 * writer's language, as their screens show them.
 */
export async function readHouseNames(
  tx: Transaction,
  { member, house }: CurrentMember,
  released: HouseNames["released"],
): Promise<HouseNames> {
  const t = wordsIn(member.language);
  const members = await listMembers(tx);
  const lists = released.shopping ? await listLists(tx) : [];
  const categories = released.money ? await listCategories(tx) : [];
  const stores = released.money ? await listStores(tx) : [];
  return {
    writerId: member.id,
    members: members.map(({ id, displayName, role }) => ({ id, name: displayName, role })),
    lists: lists
      .filter(({ currentTripId }) => currentTripId !== null)
      .map(({ id, name, kind, createdAt }) => ({
        id,
        recurring: kind === "recurring",
        name:
          name ??
          (kind === "recurring"
            ? t("shopping.supermarketList")
            : t("shopping.quickListName", { date: formatDate(createdAt, house.timeZone) })),
      })),
    categories: categories.map(({ id, name, defaultKey }) => ({
      id,
      name: name ?? t(`financeCategories.${defaultKey ?? "other"}`),
    })),
    stores: stores.map(({ id, name }) => ({ id, name })),
    released,
  };
}
