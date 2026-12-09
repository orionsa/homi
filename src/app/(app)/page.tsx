import { getTranslations } from "next-intl/server";

import { requireMember } from "@/lib/auth";
import { photoUrl } from "@/lib/photos/paths";
import { withUserTransaction } from "@/lib/db/transaction";
import { isReleased } from "@/lib/release";
import {
  listBillsNeedingPayer,
  listWaitingBills,
  type BillSummary,
  type WaitingBill,
} from "@/modules/finance";
import { getSetupChecklist, type SetupStep } from "@/modules/identity";
import { Avatar, Button, Card, ChecklistCard, CoverPhoto, isMemberColor, Plus, Text } from "@/ui";

import { SignOutButton } from "../SignOutButton";
import { NeedPayer } from "./money/bills/NeedPayer";
import { WaitingBills } from "./money/bills/WaitingBills";
import { visibleSteps } from "./setup/next-step";

/**
 * The placeholder home screen (contracts/routes.md "/"; AC-1.2): the app
 * name, the member's house, their name and avatar, and the way to their
 * profile and out. Real home content (Today) comes with later specs.
 *
 * Spec 002, with the `houses` switch on: the house's cover photo and emoji
 * (AC-4.1), the setup checklist (AC-1.7), and links to Members and House
 * settings.
 *
 * Spec 003, with the `finance` switch on: "+ Expense" and a "Money" link
 * (AC-1.1; contracts/routes.md "/").
 */
export default async function HomePage() {
  const { user, member, house } = await requireMember();
  const t = await getTranslations("home");
  const checklist = await getTranslations("checklist");
  // Spec 002 (AC-1.7): the onboarding steps still to do, until none is left.
  const housesOn = await isReleased("houses");
  const allSteps: SetupStep[] = housesOn ? await withUserTransaction(user, getSetupChecklist) : [];
  const cover = housesOn ? photoUrl(house.coverPhotoPath) : undefined;
  const financeOn = await isReleased("finance");
  // Spec 003 (AC-8.4): "Money basics" is on the checklist only while money is released.
  const steps = visibleSteps(allSteps, financeOn);
  // Spec 003 (AC-3.6): bills whose payment date has come, until an adult confirms them.
  const waiting: WaitingBill[] = financeOn ? await withUserTransaction(user, listWaitingBills) : [];
  // Spec 003 (AC-4.8): bills whose payer left the house.
  const needPayer: BillSummary[] = financeOn
    ? await withUserTransaction(user, listBillsNeedingPayer)
    : [];
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 p-4">
      <Text variant="display" tone="accent">
        Homi
      </Text>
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
      {financeOn ? (
        <div className="flex flex-wrap gap-2">
          <Button href="/money/expenses/new?back=%2F" icon={Plus}>
            {t("addExpense")}
          </Button>
          <Button href="/money" variant="secondary">
            {t("money")}
          </Button>
        </div>
      ) : null}
      <WaitingBills bills={waiting} back="/" />
      <NeedPayer bills={needPayer} />
      <ChecklistCard
        title={checklist("title")}
        steps={steps.map((step) => ({ key: step, label: checklist(step), href: `/setup/${step}` }))}
      />
      <div className="flex flex-wrap gap-2">
        {housesOn ? (
          <>
            <Button href="/members" variant="secondary">
              {t("members")}
            </Button>
            <Button href="/settings/house" variant="secondary">
              {t("houseSettings")}
            </Button>
          </>
        ) : null}
        <Button href="/profile" variant="secondary">
          {t("profile")}
        </Button>
        <SignOutButton />
      </div>
    </main>
  );
}
