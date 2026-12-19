import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { withUserTransaction } from "@/lib/db/transaction";
import { isReleased } from "@/lib/release";
import { formatDay, formatMoney, formatMonth } from "@/lib/format";
import { getTagSummary, isFinanceError, listCategories } from "@/modules/finance";
import { Button, Card, Columns, isCategoryColor, MoneyRow, type MoneyRowStatus, Text } from "@/ui";

import { MoneyScreen } from "../../MoneyScreen";

import { categoryNamer, moneyPage } from "../../money-server";
import { ManageTag } from "./ManageTag";
import { TagCharts } from "./TagCharts";

/**
 * What a tag cost (spec 003, AC-6.3, AC-6.4; contracts/routes.md
 * `/money/tags/[id]`): what its expenses finally cost in total, by
 * category, by month and by must or nice-to-have, and its expenses with
 * their refunds. Below: renaming, archiving or deleting it.
 *
 * Spec 009 (User Story 11), while `dashboard` is released: the same figures
 * as charts above the lists (`TagCharts`), and a pie row shows only that
 * category's expenses of the tag (`?category=`). While it's off, the page is
 * exactly spec 003's (AC-8.5).
 */
export default async function TagPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ category?: string | string[] }>;
}) {
  const { user } = await moneyPage();
  const withCharts = await isReleased("dashboard");
  const { id } = await params;
  const query = await searchParams;
  const t = await getTranslations("money");
  const locale = await getLocale();
  const nameOf = await categoryNamer();
  const loaded = await withUserTransaction(user, async (tx) => {
    try {
      return {
        tag: await getTagSummary(tx, id),
        categories: await listCategories(tx, { includeHidden: true }),
      };
    } catch (error) {
      if (isFinanceError(error) && error.code === "not-found") return null;
      throw error;
    }
  });
  if (!loaded) notFound();
  const { tag, categories } = loaded;
  const categoryById = new Map(categories.map((category) => [category.id, category]));
  const categoryOf = (categoryId: string) => {
    const category = categoryById.get(categoryId);
    return {
      name: category ? nameOf(category) : "",
      color: category && isCategoryColor(category.color) ? category.color : ("muted" as const),
    };
  };
  // AC-11.1: a pie row shows only that category's expenses of the tag.
  const chosen =
    withCharts &&
    typeof query.category === "string" &&
    tag.byCategory.some((each) => each.categoryId === query.category)
      ? query.category
      : null;
  const shown = chosen
    ? tag.expenses.filter((expense) => expense.categoryId === chosen)
    : tag.expenses;
  const row = (label: string, amount: number) => (
    <div key={label} className="flex items-center justify-between gap-3">
      <dt>
        <Text tone="muted" userText>
          {label}
        </Text>
      </dt>
      <dd>
        <Text weight="medium">
          <bdi dir="ltr">{formatMoney(amount)}</bdi>
        </Text>
      </dd>
    </div>
  );

  return (
    <MoneyScreen title={tag.name} userTitle section="tags" back="/money/tags">
      {tag.archived ? <Text tone="muted">{t("tagsPage.archived")}</Text> : null}
      {withCharts ? <TagCharts tag={tag} categoryOf={categoryOf} /> : null}
      <Columns
        asideFirstOnPhones
        main={
          <>
            <section className="flex flex-col gap-2" aria-labelledby="tag-expenses">
              <Text variant="subtitle" as="h2" id="tag-expenses">
                {t("tagsPage.expensesTitle")}
              </Text>
              {chosen ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Text tone="muted">
                    {t("showingCategory", { name: categoryOf(chosen).name })}
                  </Text>
                  <Button href={`/money/tags/${tag.id}#tag-expenses`} size="sm" variant="secondary">
                    {t("allCategories")}
                  </Button>
                </div>
              ) : null}
              <ul className="flex flex-col">
                {shown.map((expense) => {
                  const category = categoryById.get(expense.categoryId);
                  const statuses: MoneyRowStatus[] =
                    expense.refunded > 0
                      ? [
                          {
                            label: t("tagsPage.refundedNote", {
                              amount: formatMoney(expense.refunded),
                            }),
                            tone: "success",
                          },
                        ]
                      : [];
                  return (
                    <li key={expense.id}>
                      <MoneyRow
                        amount={expense.finalCost}
                        label={expense.description ?? (category ? nameOf(category) : "")}
                        detail={formatDay(expense.paidOn)}
                        emoji={category?.emoji}
                        statuses={statuses}
                        href={`/money/expenses/${expense.id}`}
                      />
                    </li>
                  );
                })}
              </ul>
            </section>
            <Card as="section" labelledBy="manage-tag">
              <div className="flex flex-col gap-4">
                <Text variant="subtitle" as="h2" id="manage-tag">
                  {t("tagsPage.manage")}
                </Text>
                <ManageTag
                  tagId={tag.id}
                  name={tag.name}
                  archived={tag.archived}
                  inUse={tag.expenses.length > 0}
                />
              </div>
            </Card>
          </>
        }
        aside={
          <>
            <Card as="section" labelledBy="tag-total">
              <div className="flex flex-col gap-3">
                <Text variant="subtitle" as="h2" id="tag-total">
                  {t("tagsPage.total")}
                </Text>
                <Text variant="title" as="p">
                  <bdi dir="ltr">{formatMoney(tag.total)}</bdi>
                </Text>
                <dl className="flex flex-col gap-1">
                  {row(t("status.must"), tag.must)}
                  {row(t("status.niceToHave"), tag.niceToHave)}
                </dl>
              </div>
            </Card>
            <Card as="section" labelledBy="tag-by-category">
              <div className="flex flex-col gap-2">
                <Text variant="subtitle" as="h2" id="tag-by-category">
                  {t("tagsPage.byCategory")}
                </Text>
                <dl className="flex flex-col gap-1">
                  {tag.byCategory.map((each) => {
                    const category = categoryById.get(each.categoryId);
                    return row(category ? `${category.emoji} ${nameOf(category)}` : "", each.total);
                  })}
                </dl>
              </div>
            </Card>
            <Card as="section" labelledBy="tag-by-month">
              <div className="flex flex-col gap-2">
                <Text variant="subtitle" as="h2" id="tag-by-month">
                  {t("tagsPage.byMonth")}
                </Text>
                <dl className="flex flex-col gap-1">
                  {tag.byMonth.map((each) => row(formatMonth(each.month, locale), each.total))}
                </dl>
              </div>
            </Card>
          </>
        }
      />
    </MoneyScreen>
  );
}
