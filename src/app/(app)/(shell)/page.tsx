import { getTranslations } from "next-intl/server";

import { requireMember } from "@/lib/auth";
import { photoUrl } from "@/lib/photos/paths";
import { withUserTransaction } from "@/lib/db/transaction";
import { isReleased } from "@/lib/release";
import { getSetupChecklist, type SetupStep } from "@/modules/identity";
import {
  Avatar,
  Card,
  ChecklistCard,
  Columns,
  CoverPhoto,
  isMemberColor,
  PageBody,
  Text,
  TopBar,
} from "@/ui";

/**
 * The home screen, Today (contracts/routes.md "/"; AC-1.2): the member's
 * house, their name and avatar. Real Today content comes with later specs.
 *
 * Spec 002, with the `houses` switch on: the house's cover photo and emoji
 * (AC-4.1) and the setup checklist (AC-1.7).
 *
 * Spec 006: the title is "Today" in the frame's top bar; the ways to the
 * profile, members, house settings and sign-out moved into the navigation
 * (FR-004). From 1024 px the house card and the setup checklist sit in two
 * columns (AC-2.3).
 */
export default async function HomePage() {
  const { user, member, house } = await requireMember();
  const navigation = await getTranslations("navigation");
  const checklist = await getTranslations("checklist");
  // Spec 002 (AC-1.7): the onboarding steps still to do, until none is left.
  const housesOn = await isReleased("houses");
  const steps: SetupStep[] = housesOn ? await withUserTransaction(user, getSetupChecklist) : [];
  const cover = housesOn ? photoUrl(house.coverPhotoPath) : undefined;
  return (
    <>
      <TopBar title={navigation("today")} />
      <PageBody>
        <Columns
          main={
            <Card>
              {cover ? (
                <div className="mb-3">
                  <CoverPhoto src={cover} />
                </div>
              ) : null}
              <div className="flex min-w-0 items-center gap-3">
                {isMemberColor(member.color) ? (
                  <Avatar
                    name={member.displayName}
                    color={member.color}
                    photoUrl={photoUrl(member.photoPath)}
                    size="lg"
                  />
                ) : null}
                <div className="flex min-w-0 flex-1 flex-col">
                  <Text variant="subtitle" as="p" truncate userText>
                    {member.displayName}
                  </Text>
                  <div className="flex min-w-0 items-center gap-1">
                    {housesOn && house.emoji ? (
                      <span data-testid="house-emoji">{house.emoji}</span>
                    ) : null}
                    <Text tone="muted" truncate userText>
                      {house.name}
                    </Text>
                  </div>
                </div>
              </div>
            </Card>
          }
          aside={
            <ChecklistCard
              title={checklist("title")}
              steps={steps.map((step) => ({
                key: step,
                label: checklist(step),
                href: `/setup/${step}`,
              }))}
            />
          }
        />
      </PageBody>
    </>
  );
}
