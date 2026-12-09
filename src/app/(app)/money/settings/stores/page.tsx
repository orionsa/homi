import { getTranslations } from "next-intl/server";

import { withUserTransaction } from "@/lib/db/transaction";
import { listStores } from "@/modules/finance";
import { ArrowLeft, Button, Card, EmptyState, ListChecks, Text } from "@/ui";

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
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 p-4">
      <div>
        <Button href="/money/settings" variant="ghost" icon={ArrowLeft}>
          {t("back")}
        </Button>
      </div>
      <Text variant="title" as="h1">
        {t("storesPage.title")}
      </Text>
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
    </main>
  );
}
