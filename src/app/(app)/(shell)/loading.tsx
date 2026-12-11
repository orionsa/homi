import { getTranslations } from "next-intl/server";

import { Loader } from "@/ui";

// Shown while a members-only screen loads (docs/product/ui-ux.md "Loading"):
// the Homi loader in the middle of the screen.
export default async function MembersLoading() {
  const t = await getTranslations("common");
  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <Loader label={t("loading")} />
    </main>
  );
}
