import { getFormatter, getTranslations } from "next-intl/server";

import { requireMember } from "@/lib/auth";
import { isolate } from "@/lib/format";
import { withUserTransaction } from "@/lib/db/transaction";
import { photoUrl } from "@/lib/photos/paths";
import { requireReleased } from "@/lib/release";
import { listMembers, listPendingInvites, type PendingInvite } from "@/modules/identity";
import {
  Button,
  Card,
  isMemberColor,
  memberLabels,
  MemberRow,
  PageBody,
  Plus,
  RowList,
  Text,
  TopBar,
} from "@/ui";

import { InviteLink } from "../../setup/members/InviteLink";
import { PendingInvites } from "./PendingInvites";

/**
 * The members screen (spec 002, AC-3.1–3.3; contracts/routes.md `/members`):
 * every active member with photo or initials, colour, name and role. Admins
 * also make invite links, see and cancel pending ones, add kids, and open a
 * member to change them; their own row opens their profile.
 *
 * Spec 006 (AC-2.4, AC-4.1): one line per member, avatar, first name and
 * role; the full name shows on the avatar's hover or long press.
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
  // Spec 006 (AC-4.1): first names, or full names when two share a first name.
  const labels = memberLabels(members);

  return (
    <>
      <TopBar title={t("title")} />
      <PageBody>
        <Card as="section" padding="sm">
          <RowList lines={false} label={t("listLabel")}>
            {members.map((member) => {
              const isMe = member.id === me.id;
              const label = labels.get(member.id) ?? member.displayName;
              return (
                <li key={member.id} data-testid="member-row">
                  <MemberRow
                    name={member.displayName}
                    label={isMe ? t("you", { name: isolate(label) }) : label}
                    color={isMemberColor(member.color) ? member.color : 1}
                    photoUrl={photoUrl(member.photoPath)}
                    detail={t(`roles.${member.role}`)}
                    href={isAdmin ? (isMe ? "/profile" : `/members/${member.id}`) : undefined}
                  />
                </li>
              );
            })}
          </RowList>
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
      </PageBody>
    </>
  );
}
