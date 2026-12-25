import { getTranslations } from "next-intl/server";

import { formatDay, formatMoney } from "@/lib/format";
import type { WaitingBill } from "@/modules/finance";
import { Button, Card, Chip, SectionTitle, Text } from "@/ui";

import { PaidButton } from "./PaidButton";

/**
 * "Bills waiting for you" (spec 003, AC-3.6), on the home screen and the
 * money screen, only when something is waiting: every payment whose date
 * has come and that no adult has confirmed. Fixed bills: "Paid" in one tap.
 * Variable bills: "Enter amount", on the payment's page.
 */
export async function WaitingBills({ bills, back }: { bills: WaitingBill[]; back: string }) {
  if (bills.length === 0) return null;
  const t = await getTranslations("money");
  return (
    <Card as="section" labelledBy="waiting-bills">
      <div className="flex flex-col gap-3">
        <SectionTitle id="waiting-bills">{t("bills.waitingTitle")}</SectionTitle>
        <ul className="flex flex-col gap-3">
          {bills.map((bill) => (
            <li
              key={`${bill.billId}-${bill.dueMonth}`}
              className="flex items-center justify-between gap-3"
            >
              <div className="flex min-w-0 flex-col gap-1">
                <Text truncate userText>
                  {bill.name}
                </Text>
                <Text variant="caption" tone="muted">
                  {t("bills.waitingDue", { date: formatDay(bill.dueOn) })}
                </Text>
                <div className="flex flex-wrap items-center gap-1">
                  <Text weight="medium">
                    <bdi dir="ltr">{formatMoney(bill.amount)}</bdi>
                  </Text>
                  <Chip tone={bill.isFixed ? "info" : "estimate"}>
                    {bill.isFixed ? t("status.expected") : t("status.estimate")}
                  </Chip>
                </div>
              </div>
              {bill.isFixed ? (
                <PaidButton
                  billId={bill.billId}
                  dueMonth={bill.dueMonth}
                  name={bill.name}
                  back={back}
                  oneOfMany={bills.length > 1}
                />
              ) : (
                <Button
                  href={`/money/bills/${bill.billId}/${bill.dueMonth}`}
                  size="sm"
                  variant="secondary"
                >
                  {t("bills.enterAmount")}
                </Button>
              )}
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}
