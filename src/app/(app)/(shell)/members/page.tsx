import { getFormatter, getTranslations } from "next-intl/server";

import { requireMember } from "@/lib/auth";
import { withUserTransaction } from "@/lib/db/transaction";
import { photoUrl } from "@/lib/photos/paths";
import { requireReleased } from "@/lib/release";
import { listMembers, listPendingInvites, type PendingInvite } from "@/modules/identity";
import { ArrowLeft, Button, Card, isMemberColor, MemberRow, Plus, Text } from "@/ui";

import { InviteLink } from "../../setup/members/InviteLink";
import { PendingInvites } from "./PendingInvites";

/**
 * The members screen (spec 002, AC-3.1–3.3; contracts/routes.md `/members`):
 * every active member with photo or initials, colour, name and role. Admins
 * also make invite links, see and cancel pending ones, add kids, and open a
 * member to change them; their own row opens their profile.
 */
export default async function MembersPage() {
  await requireReleased("houses");
  const { user, member: me, house } = await requireMember();
  const t = await getTranslations("members");
  const format = await getFormatter();
  const isAdmin = me.role === "admin";
  const [members, invites] = await withUserTransaction(user, async (tx) => [
    await listMembers(tx),
    isAdmin ? await listPendingInvites(tx) : ([] as PendingInvite[]),
  ]);

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 p-4">
      <div>
        <Button href="/" variant="ghost" icon={ArrowLeft}>
          {t("back")}
        </Button>
      </div>
      <Text variant="title" as="h1">
        {t("title")}
      </Text>

      <Card as="section" padding="sm">
        <ul className="flex flex-col" aria-label={t("listLabel")}>
          {members.map((member) => {
            const isMe = member.id === me.id;
            return (
              <li key={member.id} data-testid="member-row">
                <MemberRow
                  name={isMe ? t("you", { name: member.displayName }) : member.displayName}
                  color={isMemberColor(member.color) ? member.color : 1}
                  photoUrl={photoUrl(member.photoPath)}
                  detail={t(`roles.${member.role}`)}
                  href={isAdmin ? (isMe ? "/profile" : `/members/${member.id}`) : undefined}
                />
              </li>
            );
          })}
        </ul>
      </Card>

      {isAdmin ? (
        <>
          <Button href="/members/kids/new" icon={Plus} variant="secondary" fullWidth>
            {t("addKid")}
          </Button>

          <Card as="section">
            <div className="flex flex-col gap-3">
              <Text variant="subtitle" as="h2">
                {t("inviteTitle")}
              </Text>
              <Text tone="muted">{t("inviteText")}</Text>
              <InviteLink />
            </div>
          </Card>

          <Card as="section">
            <div className="flex flex-col gap-3">
              <Text variant="subtitle" as="h2">
                {t("pendingTitle")}
              </Text>
              <PendingInvites
                invites={invites.map((invite) => ({
                  id: invite.id,
                  createdBy: invite.createdByName
                    ? t("pendingBy", { name: invite.createdByName })
                    : t("pendingByFormer"),
                  expires: t("pendingExpires", {
                    date: format.dateTime(invite.expiresAt, {
                      day: "numeric",
                      month: "long",
                      hour: "2-digit",
                      minute: "2-digit",
                      timeZone: house.timeZone,
                    }),
                  }),
                }))}
              />
            </div>
          </Card>
        </>
      ) : null}
    </main>
  );
}
