import { getTranslations } from "next-intl/server";

import { Button, LogOut } from "@/ui";

/** The sign-out button: a small form posting to /sign-out (AC-1.5). */
export async function SignOutButton() {
  const t = await getTranslations("common");
  return (
    <form method="post" action="/sign-out">
      <Button type="submit" variant="secondary" icon={LogOut}>
        {t("signOut")}
      </Button>
    </form>
  );
}
