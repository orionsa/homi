import { getTranslations } from "next-intl/server";

import { formatDay } from "@/lib/format";
import { photoUrl } from "@/lib/photos/paths";
import type { MonthListItem } from "@/modules/finance";
import { isMemberColor, ListSection, MoneyRow, type MoneyRowStatus, RowList } from "@/ui";

import type { memberLabeler } from "./member-label";

/** From a recurring bill: a payment that isn't paid yet, or the expense a paid one became. */
export function isRecurring(item: MonthListItem): boolean {
  return item.kind === "bill" || item.source === "recurring";
}

/**
 * One card of the month's expenses, newest date first (spec 003, AC-1.5).
 * The month has two: the recurring ones and all the others (the product
 * owner, 2027-01-02). A card with nothing in it isn't drawn.
 */
export async function MonthExpenses({
  id,
  title,
  items,
  categoryOf,
  labelOf,
}: {
  id: string;
  title: string;
  items: readonly MonthListItem[];
  categoryOf: (id: string) => { name: string; emoji?: string };
  labelOf: ReturnType<typeof memberLabeler>;
}) {
  if (items.length === 0) return null;
  const t = await getTranslations("money");
  return (
    <ListSection title={title} id={id} titleSize="label" gap="md">
      <RowList lines={false}>
        {items.map((item) => {
          const category = categoryOf(item.categoryId);
          const statuses: MoneyRowStatus[] = [];
          if (item.kind === "bill") {
            statuses.push(
              item.status === "expected"
                ? { label: t("status.expected"), tone: "info" }
                : { label: t("status.estimate"), tone: "estimate" },
            );
          }
          if (!item.isMust) statuses.push({ label: t("status.niceToHave"), tone: "neutral" });
          if (item.kind === "expense" && item.refunded) {
            statuses.push({ label: t("status.refunded"), tone: "success" });
          }
          if (item.payer?.former) {
            statuses.push({ label: t("status.formerMember"), tone: "neutral" });
          }
          return (
            <li key={item.id}>
              <MoneyRow
                amount={item.amount}
                label={item.description ?? category.name}
                detail={`${formatDay(item.paidOn)} · ${category.name}`}
                emoji={category.emoji}
                person={
                  item.payer
                    ? {
                        name: item.payer.name,
                        label: labelOf({ id: item.paidBy, name: item.payer.name }),
                        color: isMemberColor(item.payer.color) ? item.payer.color : 1,
                        photoUrl: photoUrl(item.payer.photoPath),
                      }
                    : undefined
                }
                statuses={statuses}
                href={
                  item.kind === "bill"
                    ? `/money/bills/${item.billId}/${item.dueMonth}`
                    : `/money/expenses/${item.id}`
                }
              />
            </li>
          );
        })}
      </RowList>
    </ListSection>
  );
}
