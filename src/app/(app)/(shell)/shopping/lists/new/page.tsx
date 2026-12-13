import { getTranslations } from "next-intl/server";

import { withUserTransaction } from "@/lib/db/transaction";
import { listCategories } from "@/modules/finance";
import { FormWidth, PageBody, TopBar } from "@/ui";

import { categoryNamer } from "../../../money/money-server";
import { shoppingPage } from "../../shopping-server";
import { NewListForm } from "./NewListForm";

/**
 * Adding a recurring list (spec 005, AC-3.4; contracts/routes.md
 * `/shopping/lists/new`): a name and a category, any visible one of the
 * house, starting on Supermarket.
 */
export default async function NewListPage() {
  const { user } = await shoppingPage();
  const t = await getTranslations("shopping.newList");
  const categories = await withUserTransaction(user, (tx) => listCategories(tx));
  const nameOf = await categoryNamer();
  const start =
    categories.find((category) => category.defaultKey === "supermarket") ?? categories[0];

  return (
    <>
      <TopBar title={t("title")} back={{ href: "/shopping/settings", label: t("back") }} />
      <PageBody>
        <FormWidth>
          <NewListForm
            categoryOptions={categories.map((category) => ({
              value: category.id,
              label: nameOf(category),
            }))}
            defaultCategoryId={start?.id ?? ""}
          />
        </FormWidth>
      </PageBody>
    </>
  );
}
