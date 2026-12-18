import { getTranslations } from "next-intl/server";

import { formatMonth } from "@/lib/format";
import type { UpcomingPayment } from "@/modules/finance";
import { Card, MoneyRow, Text } from "@/ui";

/**
 * Part 6, Upcoming large expenses (AC-6.1–6.4; research R9): each payment of
 * a yearly or every-2-months bill due in the next 3 months, soonest first,
 * with "About" on an estimate, each opening its bill. Finance gives them
 * only for the current month; hidden when there are none.
 */
export async function Upcoming({
  upcoming,
  locale,
}: {
  upcoming: readonly UpcomingPayment[];
  locale: string;
}) {
  const t = await getTranslations("money.dashboard");
  if (upcoming.length === 0) return null;
  return (
    <Card as="section" labelledBy="upcoming">
      <div className="flex flex-col gap-2">
        <Text variant="subtitle" as="h2" id="upcoming">
          {t("upcoming")}
        </Text>
        <ul className="flex flex-col">
          {upcoming.map((payment) => (
            <li key={`${payment.billId}-${payment.dueMonth}`} data-upcoming={payment.billId}>
              <MoneyRow
                amount={payment.amount}
                label={payment.name}
                detail={t("expectedIn", { month: formatMonth(payment.dueMonth, locale) })}
                statuses={payment.estimate ? [{ label: t("about"), tone: "estimate" }] : []}
                href={`/money/bills/${payment.billId}`}
              />
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}
