import type { Database } from "@/lib/db/client";
import { withUserTransaction, type SignedInUser, type Transaction } from "@/lib/db/transaction";
import { isDocumentError, snoozeRenewal, snoozesOffered } from "@/modules/documents";
import { confirmBillPeriod, getBillPeriodState, isFinanceError } from "@/modules/finance";
import { getMemberNames } from "@/modules/identity";
import {
  getForAction,
  markRead,
  type NotificationAction,
  type NotificationForAction,
} from "@/modules/notifications";
import { getTripState } from "@/modules/shopping";
import {
  answerTask,
  getTaskState,
  isTaskError,
  markDone,
  takeTask,
  type TaskState,
} from "@/modules/tasks";

/**
 * Acting from a notification (spec 008, AC-2.7, AC-3.8; research R5, R7):
 * the action route (a button on a phone notification) and the list's
 * buttons both come here. Each button calls the same module function the
 * app's own button calls, by the same rules. The app layer joins the
 * modules: notifications knows the notification, tasks, shopping and
 * finance know whether it still applies. Spec 010 (research R6): "Remind me
 * tomorrow" and "Remind me in a week" on "Renewal coming up" call
 * documents' `snoozeRenewal`.
 */

/** The buttons that act from the notification; the others ("Open list", "Enter amount") open a page. */
export const ACTING_ACTIONS = [
  "accept",
  "decline",
  "take",
  "done",
  "paid",
  "snooze_day",
  "snooze_week",
] as const;
export type ActingAction = (typeof ACTING_ACTIONS)[number];

export const isActing = (action: string): action is ActingAction =>
  (ACTING_ACTIONS as readonly string[]).includes(action);

/** Why an action no longer applies ("notifications.act.refused" in messages/*.json). */
export type Refusal =
  | "deleted"
  | "reassigned"
  | "taken"
  | "done"
  | "cancelled"
  | "notAsked"
  | "changed"
  | "paid"
  | "billGone"
  /** Spec 010: someone has the renewal task: "Dana has it" (AC-9.2). */
  | "hasIt"
  /** Spec 010: the snooze would come back on or after the expiry date (AC-9.5). */
  | "tooLate";

/** The snooze buttons, and how many days each waits (research R6). */
const SNOOZES = { snooze_day: 1, snooze_week: 7 } as const;
type SnoozeAction = keyof typeof SNOOZES;
const isSnooze = (action: string): action is SnoozeAction => Object.hasOwn(SNOOZES, action);

/**
 * What a button did: done (with what to name; `remindAt`, when a snooze
 * comes back), refused (and why; `name`, who has the task), or not found.
 */
export type ActResult =
  | {
      status: "done";
      action: ActingAction;
      values: { title?: string; bill?: string; remindAt?: Date };
    }
  | { status: "refused"; refusal: Refusal; values?: { name?: string } }
  | { status: "not-found" };

/**
 * Does one button of one of the person's (`me`) notifications. `not-found`
 * for anyone else's, an unknown one, or a button it doesn't offer. Done or
 * refused, the notification is marked read. A refusal by the module (it
 * changed a moment ago) saves nothing. `db` is only passed by tests;
 * `renewalsOn` is whether documents are released (the caller reads the
 * switches).
 */
export async function runAction(
  user: SignedInUser,
  me: string,
  notificationId: string,
  action: string,
  db?: Database,
  renewalsOn = true,
): Promise<ActResult> {
  let result: ActResult;
  try {
    result = await withUserTransaction(
      user,
      async (tx): Promise<ActResult> => {
        const notification = await getForAction(tx, notificationId);
        if (!notification?.subject || !isActing(action)) return { status: "not-found" };
        if (!notification.actions.includes(action)) return { status: "not-found" };
        // A renewal's buttons do nothing while documents are off (spec 010, AC-8.6).
        if (notification.type === "renewal_coming_up" && !renewalsOn)
          return { status: "not-found" };
        if (action === "paid") return payBill(tx, notification);
        if (isSnooze(action)) return snooze(tx, notification.subject.id, action, me);
        const result = await actOnTask(tx, notification.subject.id, action, me);
        return notification.type === "renewal_coming_up"
          ? whoHasIt(tx, notification.subject.id, result)
          : result;
      },
      db,
    );
  } catch (error) {
    if (isTaskError(error) || isDocumentError(error)) {
      result = { status: "refused", refusal: "changed" };
    } else if (isFinanceError(error)) result = { status: "refused", refusal: "billGone" };
    else throw error;
  }
  if (result.status !== "not-found") {
    await withUserTransaction(user, (tx) => markRead(tx, notificationId), db);
  }
  return result;
}

/** The task's actions: everything but Paid and the snoozes. */
type TaskAction = Exclude<ActingAction, "paid" | SnoozeAction>;

/** Accept, Decline, I'll take it or Done, if the task is still as the notification found it. */
async function actOnTask(
  tx: Transaction,
  taskId: string,
  action: TaskAction,
  me: string,
): Promise<ActResult> {
  const state = await getTaskState(tx, taskId);
  const refusal = taskRefusal(state, action, me);
  if (refusal || !state) return { status: "refused", refusal: refusal ?? "deleted" };
  if (action === "accept" || action === "decline") {
    // From a notification, Decline has no reason (research R7).
    await answerTask(tx, taskId, { answer: action, seenStatus: "waiting" });
  } else if (action === "take") {
    await takeTask(tx, taskId);
  } else {
    // Done from a notification doesn't ask "Did this cost anything?" (research R7).
    await markDone(tx, taskId, { seenStatus: state.status });
  }
  return { status: "done", action, values: { title: state.title } };
}

/**
 * On a renewal, "Someone already took this task" names who (AC-9.2): the
 * task's assignee, when it has one.
 */
async function whoHasIt(tx: Transaction, taskId: string, result: ActResult): Promise<ActResult> {
  if (result.status !== "refused") return result;
  return hasIt(tx, await getTaskState(tx, taskId), result.refusal);
}

/**
 * "Remind me tomorrow" or "Remind me in a week" (spec 010, research R6):
 * while the renewal task is open with nobody on it, documents saves the
 * snooze; otherwise nothing changes and Homi says why, naming who has it.
 */
async function snooze(
  tx: Transaction,
  taskId: string,
  action: SnoozeAction,
  me: string,
): Promise<ActResult> {
  const state = await getTaskState(tx, taskId);
  const refusal = taskRefusal(state, "take", me);
  if (refusal || !state) return hasIt(tx, state, refusal ?? "deleted");
  try {
    const { remindAt } = await snoozeRenewal(tx, taskId, SNOOZES[action]);
    return { status: "done", action, values: { title: state.title, remindAt } };
  } catch (error) {
    if (isDocumentError(error) && error.code === "snooze-too-late") {
      return { status: "refused", refusal: "tooLate" };
    }
    throw error;
  }
}

/** A refusal; "taken" or "reassigned" become "<name> has it" when the task has someone. */
async function hasIt(
  tx: Transaction,
  state: TaskState | null,
  refusal: Refusal,
): Promise<ActResult> {
  if ((refusal === "taken" || refusal === "reassigned") && state?.assigneeId) {
    const person = (await getMemberNames(tx, [state.assigneeId])).get(state.assigneeId);
    if (person) return { status: "refused", refusal: "hasIt", values: { name: person.name } };
  }
  return { status: "refused", refusal };
}

/** Why a task button no longer applies, or null when it does. */
function taskRefusal(state: TaskState | null, action: TaskAction, me: string): Refusal | null {
  if (!state || state.deleted) return "deleted";
  if (state.status === "done") return "done";
  if (state.status === "cancelled") return "cancelled";
  if (action === "accept" || action === "decline") {
    if (state.status === "waiting" && state.assigneeId === me) return null;
    return state.assigneeId !== null && state.assigneeId !== me ? "reassigned" : "notAsked";
  }
  if (action === "take") return state.status === "open" ? null : "taken";
  return null;
}

/** "Paid" on a fixed bill, if its payment still waits. */
async function payBill(tx: Transaction, notification: NotificationForAction): Promise<ActResult> {
  const state = await getBillPeriodState(tx, notification.subject!.id);
  if (!state || state.deleted) return { status: "refused", refusal: "billGone" };
  if (state.paid) return { status: "refused", refusal: "paid" };
  if (!state.waiting) return { status: "refused", refusal: "billGone" };
  const result = await confirmBillPeriod(tx, state.billId, state.dueMonth);
  if (result.alreadyPaid) return { status: "refused", refusal: "paid" };
  const bill = typeof notification.params.bill === "string" ? notification.params.bill : "";
  return { status: "done", action: "paid", values: { bill } };
}

/**
 * The buttons of a notification in the list that still apply (AC-2.7):
 * Accept and Decline while the task waits for the person, I'll take it while
 * it's Open, Done until it's done or cancelled, Paid and Enter amount while
 * the payment waits, Open list while the trip is on. None for a deleted
 * subject. The snoozes while the renewal task is Open and they come back
 * before its expiry date (spec 010, AC-9.5); none of a renewal's while
 * documents are off (`renewalsOn`, AC-8.6). `states` is shared between
 * rows, so each subject is read once.
 */
export async function actionsThatApply(
  tx: Transaction,
  notification: Pick<NotificationForAction, "subject" | "actions"> & {
    type?: NotificationForAction["type"];
  },
  me: string,
  states: Map<string, unknown> = new Map(),
  renewalsOn = true,
): Promise<NotificationAction[]> {
  const { subject, actions } = notification;
  if (!subject || actions.length === 0) return [];
  if (notification.type === "renewal_coming_up" && !renewalsOn) return [];
  const key = `${subject.type}:${subject.id}`;
  const read = async <T>(load: () => Promise<T>): Promise<T> => {
    if (!states.has(key)) states.set(key, await load());
    return states.get(key) as T;
  };
  if (subject.type === "task") {
    const state = await read(() => getTaskState(tx, subject.id));
    const snoozes = actions.some(isSnooze) ? await snoozesFor(tx, subject.id, states) : [];
    return actions.filter((action) => {
      if (isSnooze(action)) return snoozes.includes(SNOOZES[action]);
      return action !== "paid" && isActing(action) && taskRefusal(state, action, me) === null;
    });
  }
  if (subject.type === "bill_period") {
    const state = await read(() => getBillPeriodState(tx, subject.id));
    return state?.waiting ? actions : [];
  }
  if (subject.type === "trip") {
    const state = await read(() => getTripState(tx, subject.id));
    return state && !state.finished && !state.deleted ? actions : [];
  }
  return [];
}

/** The snoozes still offered on a renewal task, read once per task for the list. */
async function snoozesFor(
  tx: Transaction,
  taskId: string,
  states: Map<string, unknown>,
): Promise<number[]> {
  const key = `snoozes:${taskId}`;
  if (!states.has(key)) states.set(key, await snoozesOffered(tx, taskId));
  return states.get(key) as number[];
}
