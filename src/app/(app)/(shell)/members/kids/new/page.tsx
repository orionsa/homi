import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { requireMember } from "@/lib/auth";
import { withUserTransaction } from "@/lib/db/transaction";
import { requireReleased } from "@/lib/release";
import { suggestColor } from "@/modules/identity";
import { FormWidth, isMemberColor, PageBody, TopBar } from "@/ui";

import { KidForm } from "../../../../setup/members/KidForm";

/**
 * Adding a kid from the members screen (spec 002, AC-3.4; contracts/routes.md
 * `/members/kids/new`): name, birth date, colour and photo; then back to the
 * members list. Admins only.
 */
export default async function NewKidPage() {
  await requireReleased("houses");
  const { user, member } = await requireMember();
  if (member.role !== "admin") notFound();
  const t = await getTranslations("members");
  const color = await withUserTransaction(user, suggestColor);
  const today = new Date().toISOString().slice(0, 10);
  return (
    <>
      <TopBar title={t("addKid")} back={{ href: "/members", label: t("back") }} />
      <PageBody>
        <FormWidth>
          <KidForm
            suggestedColor={isMemberColor(color) ? color : 1}
            today={today}
            doneHref="/members"
          />
        </FormWidth>
      </PageBody>
    </>
  );
}
