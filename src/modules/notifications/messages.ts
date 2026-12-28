import { createTranslator } from "next-intl";
import { z } from "zod";

import { formatDate, formatDay, formatMoney, isolate } from "@/lib/format";
import { isDay } from "@/lib/months";
import { localDayAndTime } from "@/lib/zoned-time";
import type { Language } from "@/modules/identity";

import en from "../../../messages/en.json";
import he from "../../../messages/he.json";
import type { NotificationAction, NotificationType } from "./rules/catalog";

/**
 * What a notification says (spec 008, research R6; AC-3.10).
 *
 * A notification stores its type and the values its text needs (`params`),
 * never finished text. The text is written each time it's shown or sent, in
 * the person's language at that moment, with dates and times on the house's
 * clock and the app's formats. Names come from the caller (`people`, from
 * identity), so a former or deleted member reads as such (AC-6.2).
 *
 * Values typed by people (titles, names, comments) are wrapped in direction
 * isolation, so Hebrew and English mixed in one line keep their order.
 */

const day = z.string().refine(isDay);

/** A default category's key, as messages/*.json "financeCategories" names it. */
type CategoryKey = keyof typeof en.financeCategories;
const isCategoryKey = (value: string): value is CategoryKey =>
  Object.hasOwn(en.financeCategories, value);
const line = z.string().min(1).max(200);

/** When a reminder or an alert is about: an appointment's or event's start, or a date. */
const whenSchema = z.object({
  /** A moment (an appointment, a time-slot event), as an ISO text. */
  at: z.iso.datetime({ offset: true }).nullish(),
  /** A date without a time (a to-do's due date, an all-day or multi-day event). */
  on: day.nullish(),
});

/**
 * The values each type's text needs (data-model.md `queue.params`). Checked
 * by `enqueue`, so a row's values are always ones its text can use. Who
 * caused it is the row's `actor_member_id`, not a value.
 */
export const PARAMS_SCHEMAS = {
  task_asked: z.object({ title: line }),
  task_answered: z.object({
    title: line,
    answer: z.enum(["accepted", "declined"]),
    reason: z.string().max(200).nullish(),
  }),
  task_reminder: whenSchema.extend({ title: line }),
  task_unassigned_soon: whenSchema.extend({ title: line }),
  task_comment: z.object({
    title: line,
    /** The start of the comment, up to 100 characters. */
    comment: z.string().max(100),
  }),
  event_reminder: whenSchema.extend({ title: line }),
  going_shopping: z.object({
    /** The list's name; null for the main Supermarket list and an unnamed quick list. */
    list: z.string().max(100).nullable(),
    /** The house's main list, shown as "Supermarket" in the person's language. */
    main: z.boolean(),
    /** When an unnamed quick list was made: "Quick list · 17/12/2026". */
    madeOn: day,
  }),
  bill_waiting: z.object({
    bill: line,
    /** A fixed bill's amount in agorot; null for a variable bill (the amount is entered). */
    amountAgorot: z.number().int().nullable(),
  }),
  /**
   * Spec 009 (research R4; data-model.md `notifications.is_type`). The
   * category is a default category's key, written in the reader's language,
   * or the house's own name as typed. Amounts are in agorot; `percent` is
   * spending ÷ budget, rounded down.
   */
  budget_alert: z.object({
    threshold: z.union([z.literal(80), z.literal(100)]),
    category: z.union([
      z.object({ key: z.string().refine(isCategoryKey) }),
      z.object({ name: z.string().min(1).max(60) }),
    ]),
    percent: z.number().int().min(80),
    spent: z.number().int().min(0),
    budget: z.number().int().min(1),
  }),
  /**
   * Spec 010 (data-model.md, Notifications; AC-8.3): the document's name, the
   * kind of renewal (its task's words), its expiry date, and whose it is (a
   * member's name or a car's, or null for the house). Never its notes or file.
   */
  renewal_coming_up: z.object({
    name: z.string().min(1).max(80),
    kind: z.enum(["renew", "car_test", "warranty"]),
    expiresOn: day,
    owner: z.string().min(1).max(80).nullable(),
  }),
  /** Spec 011 (research R10): why it failed is on the export screen, which it opens. */
  sheets_export_failed: z.object({}),
  /** Spec 013 (research R8): which of the three cases it is, is on the screen it opens. */
  calendar_sync_stopped: z.object({}),
  test: z.object({}),
  summary: z.object({ count: z.number().int().min(1) }),
} satisfies Record<NotificationType, z.ZodType>;

export type NotificationParams<T extends NotificationType> = z.infer<(typeof PARAMS_SCHEMAS)[T]>;

/** A notification as stored: its type, who caused it, and its values. */
export type StoredNotification = {
  type: NotificationType;
  actorMemberId: string | null;
  params: unknown;
};

/** How to write it: the person's language, the house's clock, and the names it may mention. */
export type WritingContext = {
  language: Language;
  timeZone: string;
  /** Members by id, with whether they're a former member. Missing: a deleted member. */
  people: ReadonlyMap<string, { name: string; former: boolean }>;
};

export type WrittenNotification = { title: string; body: string };

const MESSAGES = { en, he } as const;

function translator(language: Language) {
  return createTranslator({
    locale: language,
    messages: MESSAGES[language],
    namespace: "notifications",
  });
}

/**
 * The title and text of a notification, in the person's language. Throws
 * when its values don't fit its type: a bug, since `enqueue` checks them.
 */
export function writeNotification(
  notification: StoredNotification,
  context: WritingContext,
): WrittenNotification {
  const t = translator(context.language);
  const name = () => {
    const person = notification.actorMemberId
      ? context.people.get(notification.actorMemberId)
      : undefined;
    if (!person) return isolate(t("people.deleted"));
    return isolate(person.former ? t("people.former", { name: person.name }) : person.name);
  };
  const when = (value: z.infer<typeof whenSchema>) => {
    if (value.at) {
      const moment = new Date(value.at);
      const { time } = localDayAndTime(moment, context.timeZone);
      return isolate(t("when.dateAndTime", { date: formatDate(moment, context.timeZone), time }));
    }
    return isolate(value.on ? formatDay(value.on) : "");
  };

  switch (notification.type) {
    case "task_asked": {
      const params = PARAMS_SCHEMAS.task_asked.parse(notification.params);
      return {
        title: t("text.task_asked.title", { name: name() }),
        body: isolate(params.title),
      };
    }
    case "task_answered": {
      const params = PARAMS_SCHEMAS.task_answered.parse(notification.params);
      const title = isolate(params.title);
      return {
        title: t(`text.task_answered.${params.answer}`, { name: name() }),
        body: params.reason
          ? t("text.task_answered.bodyWithReason", { title, reason: isolate(params.reason) })
          : title,
      };
    }
    case "task_reminder":
    case "event_reminder":
    case "task_unassigned_soon": {
      const params = PARAMS_SCHEMAS[notification.type].parse(notification.params);
      return {
        title: t(`text.${notification.type}.title`, { when: when(params) }),
        body:
          notification.type === "task_unassigned_soon"
            ? t("text.task_unassigned_soon.body", {
                title: isolate(params.title),
                when: when(params),
              })
            : isolate(params.title),
      };
    }
    case "task_comment": {
      const params = PARAMS_SCHEMAS.task_comment.parse(notification.params);
      return {
        title: t("text.task_comment.title", { name: name(), title: isolate(params.title) }),
        body: isolate(params.comment),
      };
    }
    case "going_shopping": {
      const params = PARAMS_SCHEMAS.going_shopping.parse(notification.params);
      const shopping = createTranslator({
        locale: context.language,
        messages: MESSAGES[context.language],
        namespace: "shopping",
      });
      const list = params.main
        ? shopping("supermarketList")
        : (params.list ?? shopping("quickListName", { date: formatDay(params.madeOn) }));
      return {
        title: t("text.going_shopping.title", { name: name() }),
        body: isolate(list),
      };
    }
    case "bill_waiting": {
      const params = PARAMS_SCHEMAS.bill_waiting.parse(notification.params);
      const bill = isolate(params.bill);
      return {
        title: t("text.bill_waiting.title"),
        body:
          params.amountAgorot === null
            ? t("text.bill_waiting.bodyEnterAmount", { bill })
            : t("text.bill_waiting.body", {
                bill,
                amount: isolate(formatMoney(params.amountAgorot)),
              }),
      };
    }
    case "budget_alert": {
      const params = PARAMS_SCHEMAS.budget_alert.parse(notification.params);
      const category = isolate(
        "key" in params.category
          ? MESSAGES[context.language].financeCategories[params.category.key as CategoryKey]
          : params.category.name,
      );
      const budget = isolate(formatMoney(params.budget));
      const spent = isolate(formatMoney(params.spent));
      // 80%: "is at 82%"; 100% exactly: "has reached"; above: "is over budget" (R4).
      const body =
        params.threshold === 80
          ? t("text.budget_alert.warning", { category, percent: params.percent, budget })
          : params.spent > params.budget
            ? t("text.budget_alert.over", { category, spent, budget })
            : t("text.budget_alert.reached", { category, budget });
      return { title: t("text.budget_alert.title"), body };
    }
    case "renewal_coming_up": {
      const params = PARAMS_SCHEMAS.renewal_coming_up.parse(notification.params);
      // Its name, and whose it is in brackets: "Passport (Noam)".
      const document = params.owner
        ? `${isolate(params.name)} (${isolate(params.owner)})`
        : isolate(params.name);
      return {
        title: t("text.renewal_coming_up.title"),
        body: t(`text.renewal_coming_up.${params.kind}`, {
          document,
          date: isolate(formatDay(params.expiresOn)),
        }),
      };
    }
    case "sheets_export_failed":
      PARAMS_SCHEMAS.sheets_export_failed.parse(notification.params);
      return {
        title: t("text.sheets_export_failed.title"),
        body: t("text.sheets_export_failed.body"),
      };
    case "calendar_sync_stopped":
      PARAMS_SCHEMAS.calendar_sync_stopped.parse(notification.params);
      return {
        title: t("text.calendar_sync_stopped.title"),
        body: t("text.calendar_sync_stopped.body"),
      };
    case "test":
      PARAMS_SCHEMAS.test.parse(notification.params);
      return { title: t("text.test.title"), body: t("text.test.body") };
    case "summary": {
      const params = PARAMS_SCHEMAS.summary.parse(notification.params);
      return {
        title: t("text.summary.title", { count: params.count }),
        body: t("text.summary.body"),
      };
    }
  }
}

/** A notification's buttons with their titles in the person's language, for the phone notification. */
export function actionButtons(
  actions: readonly string[],
  language: Language,
): { action: NotificationAction; title: string }[] {
  const t = translator(language);
  return actions.map((action) => ({
    action: action as NotificationAction,
    title: t(`actions.${action as NotificationAction}`),
  }));
}
