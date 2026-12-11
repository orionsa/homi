import { getTranslations } from "next-intl/server";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";

import { requireMember } from "@/lib/auth";
import { withUserTransaction } from "@/lib/db/transaction";
import { photoUrl } from "@/lib/photos/paths";
import { requireReleased } from "@/lib/release";
import { listMembers } from "@/modules/identity";
import { Avatar, Card, FormWidth, isMemberColor, PageBody, Text, TopBar } from "@/ui";

import { KidEditForm } from "./KidEditForm";
import { RemoveMember } from "./RemoveMember";
import { RoleForm } from "./RoleForm";

/**
 * One member, for admins (spec 002, AC-3.4–3.7; contracts/routes.md
 * `/members/[id]`). A kid: edit their profile, or remove them. An adult or
 * admin: make them admin or adult, or remove them. Your own page is your
 * profile. Anyone else, or a member who isn't in the house, gets "not found".
 */
export default async function MemberPage({ params }: { params: Promise<{ id: string }> }) {
  await requireReleased("houses");
  const { id } = await params;
  const { user, member: me } = await requireMember();
  if (me.role !== "admin" || !z.uuid().safeParse(id).success) notFound();
  if (id === me.id) redirect("/profile");
  const member = (await withUserTransaction(user, listMembers)).find((m) => m.id === id);
  if (!member) notFound();
  const t = await getTranslations("members");
  const color = isMemberColor(member.color) ? member.color : 1;
  const today = new Date().toISOString().slice(0, 10);

  return (
    <>
      <TopBar title={member.displayName} back={{ href: "/members", label: t("back") }} />
      <PageBody>
        <FormWidth>
          <div className="flex min-w-0 items-center gap-3">
            <span aria-hidden="true">
              <Avatar
                name={member.displayName}
                color={color}
                photoUrl={photoUrl(member.photoPath)}
                size="lg"
              />
            </span>
            <div className="flex min-w-0 flex-col">
              <Text variant="subtitle" as="p" truncate userText>
                {member.displayName}
              </Text>
              <Text tone="muted">{t(`roles.${member.role}`)}</Text>
            </div>
          </div>

          {member.role === "kid" ? (
            <Card as="section">
              <KidEditForm
                memberId={member.id}
                displayName={member.displayName}
                color={color}
                birthDate={member.birthDate}
                photoUrl={photoUrl(member.photoPath)}
                today={today}
              />
            </Card>
          ) : (
            <Card as="section">
              <div className="flex flex-col gap-3">
                <Text variant="subtitle" as="h2">
                  {t("roleTitle")}
                </Text>
                <Text tone="muted">
                  {t(member.role === "admin" ? "roleAdminText" : "roleAdultText", {
                    name: member.displayName,
                  })}
                </Text>
                <RoleForm memberId={member.id} role={member.role} />
              </div>
            </Card>
          )}

          <RemoveMember memberId={member.id} name={member.displayName} />
        </FormWidth>
      </PageBody>
    </>
  );
}
