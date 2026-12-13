import { getTranslations } from "next-intl/server";

import { FormWidth, PageBody, TopBar } from "@/ui";

import { shoppingPage } from "../../shopping-server";
import { NewQuickListForm } from "./NewQuickListForm";

/**
 * Adding a quick list (spec 005, AC-4.1; contracts/routes.md
 * `/shopping/quick/new`): an optional name. Without one it shows as
 * "Quick list" and the day it was made.
 */
export default async function NewQuickListPage() {
  await shoppingPage();
  const t = await getTranslations("shopping.quickNew");
  return (
    <>
      <TopBar title={t("title")} back={{ href: "/shopping", label: t("back") }} />
      <PageBody>
        <FormWidth>
          <NewQuickListForm />
        </FormWidth>
      </PageBody>
    </>
  );
}
