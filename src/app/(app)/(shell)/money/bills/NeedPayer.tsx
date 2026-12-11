import { getTranslations } from "next-intl/server";

import { formatMoney } from "@/lib/format";
import type { BillSummary } from "@/modules/finance";
import { Button, Card, Chip, Text } from "@/ui";

/**
 * "Choose a new payer" (spec 003, AC-4.8), on the home screen and the money
 * screen, only when a bill's payer left the house: each such bill, with a
 * way to its page, where a payer is picked "from now on".
 */
export async function NeedPayer({ bills }: { bills: BillSummary[] }) {
  if (bills.length === 0) return null;
  const t = await getTranslations("money");
  return (
    <Card as="section" labelledBy="need-payer">
      <div className="flex flex-col gap-3">
        <Text variant="subtitle" as="h2" id="need-payer">
          {t("bills.needPayerTitle")}
        </Text>
        <Text tone="muted">{t("bills.needPayerText")}</Text>
        <ul className="flex flex-col gap-3">
          {bills.map((bill) => (
            <li key={bill.id} className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 flex-col gap-1">
                <Text truncate userText>
                  {bill.name}
                </Text>
                <div className="flex flex-wrap items-center gap-1">
                  <Text weight="medium">
                    <bdi dir="ltr">{formatMoney(bill.amount)}</bdi>
                  </Text>
                  <Chip tone="neutral">
                    {bill.payer
                      ? t("expense.formerPayer", { name: bill.payer.name })
                      : t("status.formerMember")}
                  </Chip>
                </div>
              </div>
              <Button href={`/money/bills/${bill.id}#change-bill`} size="sm" variant="secondary">
                {t("bills.choosePayer")}
              </Button>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}
