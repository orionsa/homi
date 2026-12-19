import { notFound } from "next/navigation";

import { withUserTransaction } from "@/lib/db/transaction";
import { formatDay, formatMoney } from "@/lib/format";
import { listForBill } from "@/modules/documents";
import { getBill, isFinanceError, listCategories } from "@/modules/finance";
import { Card, Chip, MoneyRow, Text, TextLink, UserText } from "@/ui";

import { documentsReleased } from "../../../documents/documents-server";
import { MoneyScreen } from "../../MoneyScreen";

import { expenseFormData } from "../../expenses/form-data";
import { categoryNamer, moneyPage } from "../../money-server";
import { billText } from "../bill-text";
import { ChangeBillForm } from "./ChangeBillForm";
import { DeleteBill } from "./DeleteBill";
import { StopBill } from "./StopBill";

/**
 * One recurring bill (spec 003; contracts/routes.md `/money/bills/[id]`):
 * its settings and its payments, the last year's and the next two, each
 * with its status, and the documents linked to it (spec 010, AC-1.7).
 * Another house's bill, a deleted one or an unknown id:
 * "page not found".
 */
export default async function BillPage({ params }: { params: Promise<{ id: string }> }) {
  const { user } = await moneyPage();
  const { id } = await params;
  const { t, monthsText, billStatuses, periodStatuses } = await billText();
  const nameOf = await categoryNamer();
  // Spec 010 (AC-1.7, AC-8.6): its documents, only while documents are released.
  const withDocuments = await documentsReleased();
  const loaded = await withUserTransaction(user, async (tx) => {
    try {
      const bill = await getBill(tx, id);
      return {
        bill,
        documents: withDocuments ? await listForBill(tx, bill.id) : [],
        categories: await listCategories(tx, { includeHidden: true }),
        form: await expenseFormData(tx, { categoryId: bill.categoryId, paidBy: bill.payerId }),
      };
    } catch (error) {
      if (isFinanceError(error) && error.code === "not-found") return null;
      throw error;
    }
  });
  if (!loaded) notFound();
  const { bill, documents, categories, form } = loaded;
  // The payments a change can start from: the ones not paid or skipped yet.
  const open = bill.periods.filter((period) => period.status === "open");
  const payments = open.map((period) => ({
    value: period.dueMonth,
    label: t("bills.paymentLabel", { date: formatDay(period.dueOn) }),
  }));
  const defaultPayment =
    (bill.nextDueMonth && open.some((period) => period.dueMonth === bill.nextDueMonth)
      ? bill.nextDueMonth
      : open[0]?.dueMonth) ?? null;
  const category = categories.find((each) => each.id === bill.categoryId);

  const facts: [string, string][] = [
    [t("bills.amount"), formatMoney(bill.amount)],
    [t("category"), category ? `${category.emoji} ${nameOf(category)}` : ""],
    [t("bills.frequency"), t(`bills.frequencies.${bill.frequency}`)],
    [t("bills.counting"), t(`bills.countings.${bill.counting}`)],
    ...(bill.spreadSide
      ? [[t("bills.spreadSide"), t(`bills.spreadSides.${bill.spreadSide}`)] as [string, string]]
      : []),
    [t("expense.paidBy"), bill.payer?.name ?? ""],
    [t("expense.paymentMethod"), t(`paymentMethods.${bill.paymentMethod ?? "none"}`)],
    [t("bills.firstDueOn"), formatDay(bill.firstDueOn)],
    ...(bill.endsOn ? [[t("bills.endsOn"), formatDay(bill.endsOn)] as [string, string]] : []),
  ];

  return (
    <MoneyScreen title={bill.name} userTitle section="bills" back="/money/bills" form>
      <div className="flex flex-col gap-1">
        <Text tone="muted">
          {bill.nextDueOn ? t("bills.next", { date: formatDay(bill.nextDueOn) }) : t("bills.ended")}
        </Text>
      </div>
      <Card>
        <dl className="flex flex-col gap-2">
          {facts.map(([label, value]) => (
            <div key={label} className="flex items-start justify-between gap-3">
              <dt>
                <Text tone="muted">{label}</Text>
              </dt>
              <dd className="text-end">
                <Text userText>{value}</Text>
              </dd>
            </div>
          ))}
        </dl>
        <div className="mt-3 flex flex-wrap gap-1">
          {billStatuses(bill).map((status) => (
            <Chip key={status.label} tone={status.tone}>
              {status.label}
            </Chip>
          ))}
        </div>
      </Card>
      {documents.length > 0 ? (
        <section className="flex flex-col gap-2" aria-labelledby="bill-documents">
          <Text variant="subtitle" as="h2" id="bill-documents">
            {t("bills.documents")}
          </Text>
          <ul className="flex flex-col gap-1" aria-label={t("bills.documents")}>
            {documents.map((document) => (
              <li key={document.id}>
                <Text>
                  <TextLink href={`/documents/${document.id}`}>
                    <UserText>{document.name}</UserText>
                  </TextLink>
                </Text>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section className="flex flex-col gap-2" aria-labelledby="bill-payments">
        <Text variant="subtitle" as="h2" id="bill-payments">
          {t("bills.payments")}
        </Text>
        <ul className="flex flex-col">
          {[...bill.periods].reverse().map((period) => (
            <li key={period.dueMonth}>
              <MoneyRow
                amount={period.amount}
                label={t("bills.paymentLabel", { date: formatDay(period.dueOn) })}
                detail={t("bills.covers", { months: monthsText(period.months) })}
                statuses={periodStatuses(period)}
                href={`/money/bills/${bill.id}/${period.dueMonth}`}
              />
            </li>
          ))}
        </ul>
      </section>
      {defaultPayment ? (
        <Card as="section" labelledBy="change-bill">
          <div className="flex flex-col gap-4">
            <Text variant="subtitle" as="h2" id="change-bill">
              {t("bills.changeTitle")}
            </Text>
            <Text tone="muted">{t("bills.changeText")}</Text>
            <ChangeBillForm
              billId={bill.id}
              payments={payments}
              defaultPayment={defaultPayment}
              values={{
                amount: bill.amount,
                categoryId: bill.categoryId,
                isMust: bill.isMust,
                payerId: bill.payerId,
                paymentMethod: bill.paymentMethod ?? "",
              }}
              categories={form.categories}
              payers={form.payers}
            />
          </div>
        </Card>
      ) : null}
      <Card as="section" labelledBy="stop-bill">
        <div className="flex flex-col gap-3">
          <Text variant="subtitle" as="h2" id="stop-bill">
            {t("bills.stopTitle")}
          </Text>
          <StopBill billId={bill.id} endsOn={bill.endsOn} />
        </div>
      </Card>
      <DeleteBill billId={bill.id} />
    </MoneyScreen>
  );
}
