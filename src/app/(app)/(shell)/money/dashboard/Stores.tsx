import { getTranslations } from "next-intl/server";

import { formatMoney } from "@/lib/format";
import type { StoreTotal } from "@/modules/finance";
import { Card, Text } from "@/ui";

/**
 * Part 6, Stores (AC-5.1, AC-5.2, AC-5.4; research R7): each store's
 * spending in the month, largest first, with its trips and average per trip
 * when it had shopping trips (and shopping is released). Hidden when no
 * expense this month has a store.
 */
export async function Stores({
  stores,
  withTrips,
}: {
  stores: readonly StoreTotal[];
  /** Trips and averages only while shopping is released. */
  withTrips: boolean;
}) {
  const t = await getTranslations("money.dashboard");
  if (stores.length === 0) return null;
  return (
    <Card as="section" labelledBy="stores">
      <div className="flex flex-col gap-2">
        <Text variant="subtitle" as="h2" id="stores">
          {t("stores")}
        </Text>
        <ul className="flex flex-col divide-y divide-border">
          {stores.map((store) => (
            <li
              key={store.storeId}
              data-store={store.storeId}
              className="flex min-h-11 items-center justify-between gap-3 py-2"
            >
              <div className="flex min-w-0 flex-col">
                <Text userText>{store.name}</Text>
                {withTrips && store.trips > 0 && store.averagePerTrip !== null ? (
                  <Text variant="caption" tone="muted">
                    {t("trips", {
                      trips: store.trips,
                      average: formatMoney(store.averagePerTrip),
                    })}
                  </Text>
                ) : null}
              </div>
              <Text weight="medium">
                <bdi dir="ltr">{formatMoney(store.spent)}</bdi>
              </Text>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}
