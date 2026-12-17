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
import { goingShopping, type GoingShopping } from "@/modules/shopping";
import {
  Avatar,
  Card,
  ChecklistCard,
  Columns,
  CoverPhoto,
  firstWord,
  isMemberColor,
  PageBody,
  Text,
  TopBar,
} from "@/ui";

import { NeedPayer } from "./money/bills/NeedPayer";
import { WaitingBills } from "./money/bills/WaitingBills";
import { visibleSteps } from "../setup/next-step";
import { GoingSign } from "./shopping/GoingSign";
import { listName } from "./shopping/list-name";
import { LiveRefresh } from "./shopping/LiveRefresh";
import { shoppingReleased } from "./shopping/shopping-server";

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
 *
 * Spec 003, with the `finance` switch on: bills waiting for "Paid" and bills
 * that need a new payer, in the main column. Adding an expense and opening
 * money are in the navigation and "+" since spec 006.
 *
 * Spec 005, while shopping is released: "<name> is going shopping" for each
 * list someone is going to, live; the shopper sees "You're going shopping"
 * with "Not going after all" (AC-6.1, AC-6.2).
 */
export default async function HomePage() {
  const { user, member, house } = await requireMember();
  const navigation = await getTranslations("navigation");
  const checklist = await getTranslations("checklist");
  // Spec 002 (AC-1.7): the onboarding steps still to do, until none is left.
  const housesOn = await isReleased("houses");
  const allSteps: SetupStep[] = housesOn ? await withUserTransaction(user, getSetupChecklist) : [];
  const cover = housesOn ? photoUrl(house.coverPhotoPath) : undefined;
  const financeOn = await isReleased("finance");
  const shoppingOn = await shoppingReleased();
  // Spec 003 (AC-8.4) and spec 005 (AC-8.4): "Money basics" and "Shopping" are on
  // the checklist only while released.
  // Spec 008 (AC-1.5, AC-7.4): "Install and notifications" too, while released.
  const steps = visibleSteps(allSteps, {
    finance: financeOn,
    shopping: shoppingOn,
    notifications: await isReleased("notifications"),
  });
  // Spec 003 (AC-3.6): bills whose payment date has come, until an adult confirms them.
  const waiting: WaitingBill[] = financeOn ? await withUserTransaction(user, listWaitingBills) : [];
  // Spec 003 (AC-4.8): bills whose payer left the house.
  const needPayer: BillSummary[] = financeOn
    ? await withUserTransaction(user, listBillsNeedingPayer)
    : [];
  // Spec 005 (AC-6.1): who is going shopping, while shopping is released.
  const going: GoingShopping[] = shoppingOn ? await withUserTransaction(user, goingShopping) : [];
  const shopping = await getTranslations("shopping");
  const names = {
    supermarket: shopping("supermarketList"),
    quickList: (date: string) => shopping("quickListName", { date }),
  };
  return (
    <>
      <TopBar title={navigation("today")} />
      <PageBody>
        <Columns
          main={
            <>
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
              {shoppingOn ? <LiveRefresh houseId={house.id} catchUpOnFirstJoin={false} /> : null}
              {going.map((sign) => (
                <GoingSign
                  key={sign.listId}
                  listId={sign.listId}
                  tripId={sign.tripId}
                  shopper={{ firstName: firstWord(sign.shopper.name), isMe: sign.isMe }}
                  listName={listName(sign.list, names, house.timeZone)}
                  href={`/shopping/lists/${sign.listId}`}
                />
              ))}
              <WaitingBills bills={waiting} back="/" />
              <NeedPayer bills={needPayer} />
            </>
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
