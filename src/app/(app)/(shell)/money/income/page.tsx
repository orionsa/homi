import { getLocale, getTranslations } from "next-intl/server";

import { withUserTransaction } from "@/lib/db/transaction";
import { formatDay, formatMonth } from "@/lib/format";
import { isMonth, monthOf, todayIn } from "@/lib/months";
import { photoUrl } from "@/lib/photos/paths";
import { listMonthIncome, listRecurringIncome } from "@/modules/finance";
import { listMembers } from "@/modules/identity";
import {
  Banknote,
  Button,
  EmptyState,
  isMemberColor,
  MoneyRow,
  MonthSwitcher,
  Plus,
  Text,
  type MoneyRowStatus,
} from "@/ui";

import { memberLabeler } from "../member-label";
import { MoneyScreen } from "../MoneyScreen";

import { moneyPage } from "../money-server";

/**
 * Income (spec 003, AC-4.5; contracts/routes.md `/money/income`): the
 * month's entries (amount, whose, every month or one-off) and the house's
 * recurring income.
 */
export default async function IncomePage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string | string[] }>;
}) {
  const { user, house } = await moneyPage();
  const params = await searchParams;
  const thisMonth = monthOf(todayIn(house.timeZone));
  const month =
    typeof params.month === "string" && isMonth(params.month) ? params.month : thisMonth;
  const t = await getTranslations("money");
  const locale = await getLocale();
  const { entries, recurring, members } = await withUserTransaction(user, async (tx) => ({
    entries: await listMonthIncome(tx, month),
    recurring: await listRecurringIncome(tx),
    members: await listMembers(tx),
  }));
  // Spec 006 (AC-4.1): the owner's first name next to their avatar.
  const labelOf = memberLabeler(members);
  const person = (owner: (typeof entries)[number]["owner"]) =>
    owner
      ? {
          name: owner.name,
          label: labelOf({ name: owner.name }),
          color: isMemberColor(owner.color) ? owner.color : 1,
          photoUrl: photoUrl(owner.photoPath),
        }
      : undefined;

  return (
    <MoneyScreen title={t("income.title")} section="income">
      <MonthSwitcher
        month={month}
        locale={locale}
        hrefFor={(other) => `/money/income?month=${other}`}
        label={t("month")}
        previousLabel={t("previousMonth")}
        nextLabel={t("nextMonth")}
      />
      <Button href="/money/income/new" icon={Plus} fullWidth>
        {t("income.add")}
      </Button>
      <section className="flex flex-col gap-2" aria-labelledby="month-income">
        <Text variant="subtitle" as="h2" id="month-income">
          {t("income.monthTitle")}
        </Text>
        {entries.length === 0 ? (
          <EmptyState icon={Banknote} title={t("income.empty")} />
        ) : (
          <ul className="flex flex-col">
            {entries.map((entry) => {
              const statuses: MoneyRowStatus[] = [
                {
                  label:
                    entry.source === "recurring"
                      ? t("income.sourceRecurring")
                      : t("income.sourceOneOff"),
                  tone: "neutral",
                },
              ];
              if (entry.owner?.former) {
                statuses.push({ label: t("status.formerMember"), tone: "neutral" });
              }
              return (
                <li key={entry.id}>
                  <MoneyRow
                    amount={entry.amount}
                    label={entry.name ?? t("income.sourceOneOff")}
                    detail={`${formatDay(entry.receivedOn)} · ${
                      entry.owner?.name ?? t("income.household")
                    }`}
                    person={person(entry.owner)}
                    statuses={statuses}
                    href={`/money/income/entries/${entry.id}`}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <section className="flex flex-col gap-2" aria-labelledby="recurring-income">
        <Text variant="subtitle" as="h2" id="recurring-income">
          {t("income.recurringTitle")}
        </Text>
        {recurring.length === 0 ? (
          <Text tone="muted">{t("income.recurringEmpty")}</Text>
        ) : (
          <ul className="flex flex-col">
            {recurring.map((income) => (
              <li key={income.id}>
                <MoneyRow
                  amount={income.amount}
                  label={income.name}
                  detail={`${income.owner?.name ?? t("income.household")} · ${
                    income.endsMonth
                      ? t("income.until", { month: formatMonth(income.endsMonth, locale) })
                      : t("income.since", { month: formatMonth(income.startsMonth, locale) })
                  }`}
                  person={person(income.owner)}
                  statuses={income.ended ? [{ label: t("income.ended"), tone: "neutral" }] : []}
                  href={`/money/income/recurring/${income.id}`}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
    </MoneyScreen>
  );
}
