import { getTranslations } from "next-intl/server";

import { requireMember } from "@/lib/auth";
import { getDesign } from "@/lib/look";
import { photoUrl } from "@/lib/photos/paths";
import { withUserTransaction } from "@/lib/db/transaction";
import { monthOf, todayIn } from "@/lib/months";
import { isReleased } from "@/lib/release";
import {
  getBudgetProgress,
  listBillsNeedingPayer,
  listCategories,
  listWaitingBills,
  type BillSummary,
  type BudgetProgress,
  type Category,
  type WaitingBill,
} from "@/modules/finance";
import { listUpcomingRenewals, type DocumentSummary } from "@/modules/documents";
import { getSetupChecklist, listMembers, type SetupStep } from "@/modules/identity";
import {
  goingShopping,
  listCurrentListCounts,
  type GoingShopping,
  type ListCount,
} from "@/modules/shopping";
import {
  listEventsComingUp,
  listOpenDueSoon,
  listToday,
  listWaitingForMe,
  type EventSummary,
  type TaskSummary,
  type TodayItem,
} from "@/modules/tasks";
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

import { documentWords } from "./documents/document-shown";
import { eventWhen, participantNamer } from "./events/event-shown";
import { NeedPayer } from "./money/bills/NeedPayer";
import { WaitingBills } from "./money/bills/WaitingBills";
import { categoryNamer } from "./money/money-server";
import { visibleSteps } from "../setup/next-step";
import { GoingSign } from "./shopping/GoingSign";
import { isTyped, listName } from "./shopping/list-name";
import { LiveRefresh } from "./shopping/LiveRefresh";
import { shoppingReleased } from "./shopping/shopping-server";
import { peopleNames, taskRowMaker } from "./tasks/task-rows";
import { eventPeople } from "./summary/people";
import type { TodayThing } from "./summary/today";
import { TodaySummary } from "./summary/TodaySummary";
import { TodayBudget } from "./TodayBudget";
import { TodayComingUp } from "./TodayComingUp";
import { TodayItems, type TodayRow } from "./TodayItems";
import { TodayOpenPool } from "./TodayOpenPool";
import { TodayRenewals } from "./TodayRenewals";
import { TodayShopping } from "./TodayShopping";
import { TodayWaiting } from "./TodayWaiting";

/** How many days after today "Coming up" shows (spec 008, AC-8.3). */
const COMING_UP_DAYS = 3;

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
 *
 * Spec 008 (User Story 8; research R13): Today's sections, in this order,
 * each only while its feature is released (AC-8.9) and only when it has
 * something (AC-8.7): waiting for my answer, today, the open pool due within
 * 2 days (the wide column from 1024 px), then coming up (tasks), shopping
 * lists with items and "going shopping" (shopping), bills (finance, as spec
 * 003 built them) and the setup checklist (beside them). With all of them
 * empty, "Nothing needs you today" (AC-8.8).
 *
 * Spec 009 (User Story 7; research R10), while `finance` and `dashboard` are
 * released: this month's spending against budget, right after the bills,
 * hidden without budgets this month (AC-7.1–7.3).
 *
 * Spec 010 (User Story 7), while `documents` and `tasks` are released:
 * "Renewals", right after "Coming up", in the second column from 1024 px,
 * hidden when empty (AC-7.1–7.3, AC-8.6).
 *
 * Spec 012, in the new look and while `tasks` is released: the summary card,
 * with the next thing today, after the house's card and before "Waiting for my
 * answer" (AC-3.1, AC-6.5).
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
  const tasksOn = await isReleased("tasks");
  const shoppingOn = await shoppingReleased();
  // Spec 010 (AC-8.6): documents need both switches.
  const documentsOn = tasksOn && (await isReleased("documents"));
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
  // Spec 009 (AC-7.1): this month against budget, while the dashboard is released.
  const budgetOn = financeOn && (await isReleased("dashboard"));
  const budget: { progress: BudgetProgress; categories: Category[] } | null = budgetOn
    ? await withUserTransaction(user, async (tx) => ({
        progress: await getBudgetProgress(tx, monthOf(todayIn(house.timeZone))),
        categories: await listCategories(tx, { includeHidden: true }),
      }))
    : null;
  const categoryName = budget ? await categoryNamer() : null;
  const budgetNameOf = (id: string) => {
    const category = budget?.categories.find((each) => each.id === id);
    return category && categoryName ? categoryName(category) : "";
  };
  // Spec 005 (AC-6.1): who is going shopping, while shopping is released.
  const going: GoingShopping[] = shoppingOn ? await withUserTransaction(user, goingShopping) : [];
  // Spec 008 (AC-8.1–8.5): the tasks sections and the shopping lists with items.
  const today = await getTranslations("today");
  const now = new Date();
  const read = await withUserTransaction(user, async (tx) => ({
    waitingTasks: tasksOn ? await listWaitingForMe(tx) : ([] as TaskSummary[]),
    todayItems: tasksOn ? await listToday(tx, now) : ([] as TodayItem[]),
    openSoon: tasksOn ? await listOpenDueSoon(tx) : ([] as TaskSummary[]),
    comingUp: tasksOn ? await listEventsComingUp(tx, COMING_UP_DAYS) : ([] as EventSummary[]),
    lists: shoppingOn ? await listCurrentListCounts(tx) : ([] as ListCount[]),
    members: tasksOn ? await listMembers(tx) : [],
    renewals: documentsOn ? await listUpcomingRenewals(tx) : ([] as DocumentSummary[]),
  }));
  const documentRow = documentsOn ? (await documentWords()).row : null;
  const rowOf = await taskRowMaker(read.members, house.timeZone);
  const people = peopleNames(read.members);
  const participantName = await participantNamer(read.members);
  const eventRow = (event: EventSummary) => ({
    title: event.title,
    when: eventWhen(event, house.timeZone),
    location: event.location ?? undefined,
    participants:
      event.participants.length > 0
        ? event.participants.map(participantName).join(", ")
        : undefined,
    href: `/events/${event.id}`,
  });
  const todayRows: TodayRow[] = read.todayItems.map((item) =>
    item.kind === "task"
      ? { kind: "task", id: item.task.id, row: rowOf(item.task) }
      : { kind: "event", id: item.event.id, row: eventRow(item.event) },
  );
  // Spec 012 (AC-3.3): the same items, as the summary card needs them.
  const withSummary = tasksOn && (await getDesign()).kind === "look";
  const things = read.todayItems.map((item): TodayThing => {
    if (item.kind === "task") {
      const row = rowOf(item.task);
      return {
        href: row.href,
        title: row.title,
        startsAt: item.task.startsAt?.getTime() ?? null,
        endsAt: item.task.endsAt?.getTime() ?? null,
        color: row.assignee?.color ?? null,
        people: row.assignee ? [row.assignee] : [],
        guests: [],
        names: row.assignee ? [row.assignee.label] : [],
      };
    }
    const { event } = item;
    return {
      href: `/events/${event.id}`,
      title: event.title,
      startsAt: event.startsAt?.getTime() ?? null,
      endsAt: event.endsAt?.getTime() ?? null,
      color: null,
      ...eventPeople(event.participants, participantName),
    };
  });
  const shopping = await getTranslations("shopping");
  const names = {
    supermarket: shopping("supermarketList"),
    quickList: (date: string) => shopping("quickListName", { date }),
  };
  const listRows = read.lists.map((list) => ({
    id: list.id,
    name: listName(list, names, house.timeZone),
    userName: isTyped(list),
    count: shopping("itemCount", { count: list.itemCount }),
  }));
  // AC-8.7: every section empty (the setup checklist is not a section).
  const nothing =
    read.waitingTasks.length === 0 &&
    todayRows.length === 0 &&
    read.openSoon.length === 0 &&
    read.comingUp.length === 0 &&
    read.renewals.length === 0 &&
    listRows.length === 0 &&
    going.length === 0 &&
    waiting.length === 0 &&
    needPayer.length === 0 &&
    (budget === null || budget.progress.total === null);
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
              {withSummary ? (
                <TodaySummary
                  things={things}
                  timeZone={house.timeZone}
                  day={todayIn(house.timeZone, now)}
                  minute={Math.floor(now.getTime() / 60_000)}
                />
              ) : null}
              {nothing ? (
                <div data-testid="today-nothing">
                  <Card>
                    <Text tone="muted">{today("nothing")}</Text>
                  </Card>
                </div>
              ) : null}
              {read.waitingTasks.length > 0 ? (
                <TodayWaiting
                  title={today("waiting")}
                  rows={read.waitingTasks.map((task) => ({ id: task.id, row: rowOf(task) }))}
                  people={people}
                />
              ) : null}
              {todayRows.length > 0 ? <TodayItems title={today("today")} rows={todayRows} /> : null}
              {read.openSoon.length > 0 ? (
                <TodayOpenPool
                  title={today("openPool")}
                  rows={read.openSoon.map((task) => ({ id: task.id, row: rowOf(task) }))}
                  people={people}
                />
              ) : null}
            </>
          }
          aside={
            <>
              {read.comingUp.length > 0 ? (
                <TodayComingUp
                  title={today("comingUp")}
                  rows={read.comingUp.map((event) => ({ id: event.id, row: eventRow(event) }))}
                />
              ) : null}
              {documentRow && read.renewals.length > 0 ? (
                <TodayRenewals
                  title={today("renewals")}
                  rows={read.renewals.map((document) => ({
                    id: document.id,
                    row: documentRow(document),
                  }))}
                />
              ) : null}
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
              {listRows.length > 0 ? (
                <TodayShopping title={today("shopping")} lists={listRows} />
              ) : null}
              <WaitingBills bills={waiting} back="/" />
              <NeedPayer bills={needPayer} />
              {budget ? <TodayBudget budgets={budget.progress} nameOf={budgetNameOf} /> : null}
              <ChecklistCard
                title={checklist("title")}
                steps={steps.map((step) => ({
                  key: step,
                  label: checklist(step),
                  href: `/setup/${step}`,
                }))}
              />
            </>
          }
        />
      </PageBody>
    </>
  );
}
