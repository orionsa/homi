import { getTranslations } from "next-intl/server";

import { withUserTransaction } from "@/lib/db/transaction";
import { listStores } from "@/modules/finance";
import { Card, EmptyState, ListChecks } from "@/ui";

import { MoneyScreen } from "../../MoneyScreen";

import { moneyPage } from "../../money-server";
import { StoreRow } from "./StoreRow";

/**
 * The house's stores (spec 003, AC-7.6; contracts/routes.md
 * `/money/settings/stores`): rename, hide and show them. Stores are added
 * while entering an expense.
 */
export default async function StoresPage() {
  const { user } = await moneyPage();
  const t = await getTranslations("money");
  const stores = await withUserTransaction(user, (tx) => listStores(tx, { includeHidden: true }));
  return (
    <MoneyScreen title={t("storesPage.title")} section="settings" back="/money/settings">
      {stores.length === 0 ? (
        <EmptyState icon={ListChecks} title={t("storesPage.empty")} />
      ) : (
        <ul className="flex flex-col gap-3">
          {stores.map((store) => (
            <li key={store.id}>
              <Card>
                <StoreRow storeId={store.id} name={store.name} hidden={store.hidden} />
              </Card>
            </li>
          ))}
        </ul>
      )}
    </MoneyScreen>
  );
}
