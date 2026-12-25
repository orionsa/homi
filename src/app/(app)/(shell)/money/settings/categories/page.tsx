import { getTranslations } from "next-intl/server";

import { withUserTransaction } from "@/lib/db/transaction";
import { listCategories } from "@/modules/finance";
import { Button, Card, categoryColors, Chip, isCategoryColor, RowList, Text } from "@/ui";

import { MoneyScreen } from "../../MoneyScreen";

import { categoryNamer, moneyPage } from "../../money-server";
import { CategoryForm } from "./CategoryForm";
import { CategoryRowActions } from "./CategoryRowActions";

/**
 * The house's categories (spec 003, AC-7.1–7.5; contracts/routes.md
 * `/money/settings/categories`): every category in the house's order, with
 * up and down, hide or show, and its page to rename, change its look or
 * delete it; and a form to add one.
 */
export default async function CategoriesPage() {
  const { user } = await moneyPage();
  const t = await getTranslations("money");
  const nameOf = await categoryNamer();
  const categories = await withUserTransaction(user, (tx) =>
    listCategories(tx, { includeHidden: true }),
  );
  // Each category has a colour of its own (decision #91): a new one starts
  // with the first free colour; with all 24 taken, no more can be added.
  const taken = categories.map((category) => category.color).filter(isCategoryColor);
  const free = categoryColors.find((color) => !taken.includes(color));
  return (
    <MoneyScreen title={t("categoriesPage.title")} section="settings" back="/money/settings">
      {/* Not on a card in the new look: beside three buttons, a name needs the whole width. */}
      <RowList as="ol" lines="gap" label={t("categoriesPage.title")}>
        {categories.map((category, index) => {
          const name = nameOf(category);
          return (
            <li
              key={category.id}
              // One line: a long name goes onto more lines beside the buttons
              // (spec 006, AC-2.7).
              className="flex items-center justify-between gap-2"
            >
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <span aria-hidden="true">{category.emoji}</span>
                <Button href={`/money/settings/categories/${category.id}`} variant="ghost" wrap>
                  {name}
                </Button>
                {category.hidden ? <Chip tone="neutral">{t("categoriesPage.hidden")}</Chip> : null}
              </div>
              <CategoryRowActions
                categoryId={category.id}
                name={name}
                hidden={category.hidden}
                first={index === 0}
                last={index === categories.length - 1}
              />
            </li>
          );
        })}
      </RowList>
      <Card as="section" labelledBy="add-category">
        <div className="flex flex-col gap-4">
          <Text variant="subtitle" as="h2" id="add-category">
            {t("categoriesPage.addTitle")}
          </Text>
          {free === undefined ? (
            <Text tone="muted">{t("categoriesPage.full", { count: categoryColors.length })}</Text>
          ) : (
            // Not keyed by the free colour: saving refreshes this page in the same
            // response, and a new form would miss its "Category added" message.
            // The form moves to the next free colour itself.
            <CategoryForm color={free} taken={taken} />
          )}
        </div>
      </Card>
    </MoneyScreen>
  );
}
