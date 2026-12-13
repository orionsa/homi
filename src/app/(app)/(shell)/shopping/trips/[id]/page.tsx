import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { withUserTransaction } from "@/lib/db/transaction";
import { formatMoney } from "@/lib/format";
import { getTrip, isShoppingError, type TripAmount, type TripDetails } from "@/modules/shopping";
import { Card, Chip, MoneyRow, PageBody, Text, TopBar, UserText } from "@/ui";

import { isTyped } from "../../list-name";
import { shoppingPage } from "../../shopping-server";
import { tripWords } from "../../trip-shown";

/**
 * One finished trip (spec 005, AC-5.2, AC-5.3; contracts/routes.md
 * `/shopping/trips/[id]`): when, where and who; its expenses as they are in
 * money now, each a link to it, marked "changed in money" (with what was
 * typed) or "deleted in money"; then what was bought and what wasn't.
 * Another house's trip, an open one or an unknown id: "page not found".
 */
export default async function TripPage({ params }: { params: Promise<{ id: string }> }) {
  const { user, house } = await shoppingPage();
  const { id } = await params;
  const h = await getTranslations("shopping.history");
  const groupName = await getTranslations("shoppingGroups");
  let trip: TripDetails;
  try {
    trip = await withUserTransaction(user, (tx) => getTrip(tx, id));
  } catch (error) {
    if (isShoppingError(error) && error.code === "not-found") notFound();
    throw error;
  }
  const words = await tripWords(house.timeZone);

  const side = (key: "must" | "notMust", amount: TripAmount) => {
    const label = h(`${key}Label`);
    if (amount.expenseId && !amount.deleted) {
      return (
        <MoneyRow
          href={`/money/expenses/${amount.expenseId}`}
          amount={amount.amount}
          label={label}
          statuses={
            amount.changed
              ? [{ label: h("changedFrom", { amount: formatMoney(amount.typed) }), tone: "info" }]
              : []
          }
        />
      );
    }
    // Deleted in money (its page is gone), or 0 with no expense.
    return (
      <div className="flex min-h-11 items-center justify-between gap-3 px-1 py-2">
        <span className="flex flex-col gap-1">
          <Text>{label}</Text>
          {amount.deleted ? (
            <span>
              <Chip tone="estimate">{h("deletedInMoney")}</Chip>
            </span>
          ) : null}
        </span>
        <Text tone={amount.deleted ? "muted" : undefined}>
          <bdi>{formatMoney(amount.deleted ? amount.typed : amount.amount)}</bdi>
        </Text>
      </div>
    );
  };

  const items = (groups: TripDetails["bought"], heading: string, headingId: string) => (
    <Card as="section" labelledBy={headingId}>
      <div className="flex flex-col gap-3">
        <Text variant="subtitle" as="h2" id={headingId}>
          {heading}
        </Text>
        {groups.length === 0 ? (
          <Text tone="muted">{h("none")}</Text>
        ) : (
          groups.map(({ group, items: inGroup }) => (
            <div key={group} className="flex flex-col gap-1">
              <Text variant="label" tone="muted" as="h3">
                {groupName(group)}
              </Text>
              <ul className="flex flex-col gap-1">
                {inGroup.map((item) => (
                  <li key={item.id}>
                    <UserText>{item.name}</UserText>
                    {item.quantity ? (
                      <Text as="span" tone="muted">
                        {" · "}
                        <UserText>{item.quantity}</UserText>
                      </Text>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
      </div>
    </Card>
  );

  return (
    <>
      <TopBar
        title={words.listTitle(trip)}
        userText={isTyped(trip.list)}
        back={{ href: "/shopping/history", label: h("back") }}
      />
      <PageBody>
        <Text tone="muted">
          {h("detail", { date: words.day(trip), store: words.store(trip), who: words.who(trip) })}
        </Text>
        <Card as="section" labelledBy="trip-money">
          <div className="flex flex-col gap-1">
            <Text variant="subtitle" as="h2" id="trip-money">
              {h("inMoney")}
            </Text>
            {side("must", trip.must)}
            {side("notMust", trip.notMust)}
            <div className="flex items-center justify-between gap-3 border-t border-border px-1 pt-2">
              <Text variant="label">{h("total")}</Text>
              <Text variant="label">
                <bdi>{formatMoney(trip.total)}</bdi>
              </Text>
            </div>
          </div>
        </Card>
        {items(trip.bought, h("bought"), "trip-bought")}
        {items(trip.notBought, h("notBought"), "trip-not-bought")}
      </PageBody>
    </>
  );
}
