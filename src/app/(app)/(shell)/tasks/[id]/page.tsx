import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { withUserTransaction } from "@/lib/db/transaction";
import { formatDate, formatMoney, isolate } from "@/lib/format";
import { photoUrl } from "@/lib/photos/paths";
import { isReleased } from "@/lib/release";
import { getRenewalForTask } from "@/modules/documents";
import { listExpensesBySource } from "@/modules/finance";
import { listMembers } from "@/modules/identity";
import {
  getTask,
  getTaskState,
  isTaskError,
  localDayAndTime,
  type TaskPerson,
} from "@/modules/tasks";
import {
  Button,
  CalendarDays,
  Card,
  FileText,
  Chip,
  EmptyState,
  isMemberColor,
  MoneyRow,
  Text,
  Trash2,
  UserText,
  type ChipTone,
} from "@/ui";

import { renewalTitle } from "../renewal-title";
import { peopleNames } from "../task-rows";
import { TaskButtons } from "../TaskButtons";
import { taskWhen } from "../task-when";
import { Photos } from "../Photos";
import { repeatWords, type RepeatTranslator } from "../repeat-words";
import { Comments, type CommentView } from "./Comments";
import { tasksPage } from "../tasks-server";
import { TasksScreen } from "../TasksScreen";

const STATUS_TONE: Record<string, ChipTone> = {
  open: "accent",
  waiting: "info",
  accepted: "success",
  done: "neutral",
  cancelled: "neutral",
};

/**
 * One task (spec 007; contracts/routes.md `/tasks/[id]`): its fields, its
 * status and who did what ("Waiting for <name>", who asked, "Declined by
 * <name>" and why: AC-2.1, AC-2.5, AC-2.7), and the buttons its status
 * allows the person (AC-1.3, AC-1.6–1.8, AC-2.3, AC-2.4), with Edit and
 * Delete (AC-1.9, AC-1.10), its event (AC-6.3), and its comments (AC-7.1,
 * AC-7.2; former members labelled as such) and photos (AC-7.3, AC-7.4). Another
 * house's task or an unknown id: "page not found". A deleted one (opened from
 * a notification, spec 008 AC-2.7) says it was deleted, with a way to "Deleted
 * tasks". Opened from a notification (`?from=notification`, spec 008 AC-3.9),
 * its buttons come first, under its status.
 *
 * While `finance` is released (AC-8.5): "Did this cost anything?" after
 * "Mark done" (AC-8.1), and the expenses that came from the task, read from
 * money each time, so they show their current amount or "deleted in money"
 * (AC-8.3, AC-8.4; research R9).
 *
 * A renewal task (spec 010), while documents are released: "Renewed until?"
 * after "Mark done" (AC-5.1), and no cost question when its document has a
 * live bill (AC-5.2).
 */
export default async function TaskPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { user, house } = await tasksPage();
  const { id } = await params;
  // Spec 008 (AC-3.9): opened from a notification, its buttons come first.
  const fromNotification = (await searchParams).from === "notification";
  const t = await getTranslations("tasks");
  const finance = await isReleased("finance");
  // Spec 010 (AC-4.5): a renewal task links to its document while documents
  // are released (the page itself already needs tasks).
  const documents = await isReleased("documents");
  const renewalWords = await getTranslations("tasks.renewal");
  const locale = await getLocale();
  const loaded = await withUserTransaction(user, async (tx) => {
    try {
      const task = await getTask(tx, id);
      return {
        task,
        members: await listMembers(tx),
        expenses: finance ? await listExpensesBySource(tx, "task", [task.id]) : [],
        // Spec 010 (AC-5.1, AC-5.2): a renewal task's document, only while documents are released.
        renewal: documents && task.renewalDocumentId ? await getRenewalForTask(tx, task.id) : null,
      };
    } catch (error) {
      if (isTaskError(error) && error.code === "not-found") {
        // Spec 008 (AC-2.7): a deleted task, opened from a notification, says so.
        const state = await getTaskState(tx, id);
        return state?.deleted ? { deletedTitle: state.title, task: null } : null;
      }
      throw error;
    }
  });
  if (!loaded) notFound();
  if (loaded.task === null) {
    return (
      <TasksScreen title={t("deletedTask.title")} back="/tasks">
        <EmptyState
          icon={Trash2}
          title={t("deletedTask.title")}
          description={t("deletedTask.body", { title: isolate(loaded.deletedTitle) })}
        />
        <div>
          <Button href="/tasks/deleted" variant="secondary" icon={Trash2}>
            {t("deletedLink")}
          </Button>
        </div>
      </TasksScreen>
    );
  }
  const { task, members, expenses, renewal } = loaded;

  const nameOf = (person: TaskPerson) =>
    person.former ? t("page.formerMember", { name: person.name }) : person.name;
  const fields: { label: string; value: ReactNode }[] = [
    { label: t("page.type"), value: t(`type.${task.type}`) },
  ];
  const when = taskWhen(task, house.timeZone);
  if (when) {
    fields.push({ label: t(task.type === "todo" ? "page.due" : "page.when"), value: when });
  }
  // AC-9.1: a repeating task's rule in words, with who takes turns.
  if (task.repeat) {
    const repeatT = (await getTranslations("tasks.repeat")) as unknown as RepeatTranslator;
    fields.push({
      label: t("page.repeats"),
      value: (
        <span className="flex flex-col gap-0.5">
          {/* Names keep their own direction inside the sentence. */}
          <span>
            {repeatWords(
              task.repeat.rule,
              task.repeat.rotation.map((person) => isolate(nameOf(person))),
              repeatT,
              locale,
            )}
          </span>
          {task.repeat.detached ? (
            <Text as="span" variant="caption" tone="muted">
              {t("page.detached")}
            </Text>
          ) : null}
        </span>
      ),
    });
  }
  if (task.location) {
    fields.push({ label: t("page.location"), value: <UserText>{task.location}</UserText> });
  }
  fields.push({
    label: t("page.assignee"),
    value: task.assignee ? (
      <UserText>
        {task.status === "waiting"
          ? t("page.waitingFor", { name: nameOf(task.assignee) })
          : nameOf(task.assignee)}
      </UserText>
    ) : (
      t("row.open")
    ),
  });
  // AC-2.5: the last decline and its reason, until someone takes or assigns it.
  if (task.status === "open" && task.declined) {
    fields.push({
      label: t("page.declinedBy", {
        name: task.declined.by ? nameOf(task.declined.by) : t("changed.someone"),
      }),
      value: task.declined.reason ? (
        <UserText>{t("page.declinedReason", { reason: task.declined.reason })}</UserText>
      ) : (
        "—"
      ),
    });
  }
  if (task.forWhom.length > 0) {
    fields.push({
      label: t("page.forWhom"),
      value: <UserText>{task.forWhom.map(nameOf).join(", ")}</UserText>,
    });
  }
  // Spec 010 (AC-4.5): a renewal task's document, with a way to it.
  if (task.renewalDocumentId && documents) {
    fields.push({
      label: renewalWords("document"),
      value: (
        <Button
          href={`/documents/${task.renewalDocumentId}`}
          variant="ghost"
          size="sm"
          icon={FileText}
          wrap
        >
          <UserText>{task.title}</UserText>
        </Button>
      ),
    });
  }
  // AC-6.3: its event, while the event isn't deleted, with a way to it.
  if (task.event) {
    fields.push({
      label: t("page.event"),
      value: (
        <Button
          href={`/events/${task.event.id}`}
          variant="ghost"
          size="sm"
          icon={CalendarDays}
          wrap
        >
          {task.event.title}
        </Button>
      ),
    });
  }
  if (task.description) {
    fields.push({
      label: t("page.description"),
      value: (
        <span className="whitespace-pre-line">
          <UserText>{task.description}</UserText>
        </span>
      ),
    });
  }

  const history: string[] = [];
  if (task.createdBy) history.push(t("page.createdBy", { name: nameOf(task.createdBy) }));
  // AC-2.1: who asked, while someone else has it.
  if (task.assignedBy && task.assignee && task.assignedBy.id !== task.assignee.id) {
    history.push(t("page.askedBy", { name: nameOf(task.assignedBy) }));
  }
  if (task.status === "done" && task.doneBy && task.doneAt) {
    history.push(
      t("page.doneBy", {
        name: nameOf(task.doneBy),
        date: formatDate(task.doneAt, house.timeZone),
      }),
    );
  }
  if (task.status === "cancelled" && task.cancelledBy && task.cancelledAt) {
    history.push(
      t("page.cancelledBy", {
        name: nameOf(task.cancelledBy),
        date: formatDate(task.cancelledAt, house.timeZone),
      }),
    );
  }

  const comments: CommentView[] = task.comments.map((comment) => ({
    id: comment.id,
    authorName: comment.author ? nameOf(comment.author) : t("changed.someone"),
    authorColor: comment.author && isMemberColor(comment.author.color) ? comment.author.color : 1,
    authorPhotoUrl: photoUrl(comment.author?.photoPath),
    when: `${formatDate(comment.createdAt, house.timeZone)} ${
      localDayAndTime(comment.createdAt, house.timeZone).time
    }`,
    body: comment.body,
    edited: comment.editedAt !== null,
    mine: comment.mine,
  }));

  const buttons = (
    <TaskButtons
      taskId={task.id}
      status={task.status}
      buttons={task.buttons}
      editHref={`/tasks/${task.id}/edit`}
      people={peopleNames(members)}
      // Spec 010 (AC-5.2): a document with a live bill isn't asked about the cost.
      askCost={finance && !renewal?.isLinkedToBill}
      repeating={task.repeat !== null}
      renewalDocumentId={renewal?.documentId}
    />
  );

  return (
    <TasksScreen title={renewalTitle(renewalWords, task)} userTitle back="/tasks" form>
      <div className="flex flex-wrap gap-2">
        <Chip tone={STATUS_TONE[task.status] ?? "neutral"}>{t(`status.${task.status}`)}</Chip>
        {task.overdue ? <Chip tone="warning">{t("row.overdue")}</Chip> : null}
      </div>
      {fromNotification ? buttons : null}
      <Card as="section">
        <dl className="flex flex-col gap-3">
          {fields.map((field) => (
            <div key={field.label} className="flex flex-col gap-0.5">
              <dt>
                <Text variant="caption" tone="muted">
                  {field.label}
                </Text>
              </dt>
              <dd>
                <Text>{field.value}</Text>
              </dd>
            </div>
          ))}
        </dl>
      </Card>
      {expenses.length > 0 ? (
        <Card as="section" labelledBy="task-expenses">
          <div className="flex flex-col gap-2">
            <Text variant="subtitle" as="h2" id="task-expenses">
              {t("cost.listTitle")}
            </Text>
            <ul className="flex flex-col">
              {expenses.map((expense) => (
                <li key={expense.id}>
                  {expense.deleted ? (
                    // Its page in money is gone: no link, just what it was.
                    <div className="flex min-h-11 items-center justify-between gap-3 px-1 py-2">
                      <span className="flex flex-col gap-1">
                        <Text>{t("cost.expense")}</Text>
                        <span>
                          <Chip tone="estimate">{t("cost.deletedInMoney")}</Chip>
                        </span>
                      </span>
                      <Text tone="muted">
                        <bdi dir="ltr">{formatMoney(expense.amount)}</bdi>
                      </Text>
                    </div>
                  ) : (
                    <MoneyRow
                      href={`/money/expenses/${expense.id}`}
                      amount={expense.amount}
                      label={t("cost.expense")}
                    />
                  )}
                </li>
              ))}
            </ul>
          </div>
        </Card>
      ) : null}
      {history.map((line) => (
        <Text key={line} variant="caption" tone="muted">
          {line}
        </Text>
      ))}
      {fromNotification ? null : buttons}
      <Photos
        owner={{ taskId: task.id }}
        photos={task.photos.map((photo) => ({ id: photo.id, url: photoUrl(photo.path) ?? "" }))}
      />
      <Comments taskId={task.id} comments={comments} />
    </TasksScreen>
  );
}
