import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { todayIn, type Day } from "@/lib/months";
import { getMemberLabels } from "@/modules/identity";
import { getRenewalTasks, type RenewalTaskState, type TaskPerson } from "@/modules/tasks";

import { requireMember } from "../current";
import { DocumentError } from "../errors";
import {
  daysToExpiry,
  groupOf,
  renewalState,
  type DocumentGroup,
  type RenewalState,
} from "../rules/renewal-state";
import { documentFiltersSchema, type DocumentType } from "../schemas";

/**
 * Whose a document is (AC-1.3, AC-3.2): a member, with their name and
 * colour ("former member" once they've left, AC-8.4), a car, or the house
 * (null).
 */
export type DocumentOwner =
  | {
      kind: "member";
      id: string;
      name: string;
      color: number;
      photoPath: string | null;
      former: boolean;
    }
  | { kind: "car"; label: string }
  | null;

/** One row of the documents list (AC-3.1, AC-3.2; contracts/documents-module.md). */
export type DocumentSummary = {
  id: string;
  name: string;
  type: DocumentType;
  expiresOn: Day;
  leadDays: number;
  owner: DocumentOwner;
  hasFile: boolean;
  group: DocumentGroup;
  state: RenewalState;
  /** 12 for "in 12 days", 0 on the day, −3 for "expired 3 days ago". */
  daysToExpiry: number;
  /** The latest renewal task's id, unless it was deleted. */
  taskId: string | null;
  /** Who has the open renewal task; null in the open pool or with no open task. */
  assignee: TaskPerson | null;
};

/** The columns every query reads. */
export type DocumentColumns = {
  id: string;
  name: string;
  type: string;
  member_id: string | null;
  car_label: string | null;
  expires_on: string;
  lead_days: number;
  notes: string | null;
  recurring_expense_id: string | null;
  renewal_task_id: string | null;
  renewal_for: string | null;
  file_path: string | null;
  file_name: string | null;
  file_size: number | null;
  updated_at: Date | string;
  deleted_at: Date | string | null;
};

/** The house's documents, as rows with every column the queries use. */
export function selectDocuments(tx: Transaction, houseId: string) {
  return tx
    .selectFrom("documents.documents")
    .select([
      "id",
      "name",
      "type",
      "member_id",
      "car_label",
      sql<string>`expires_on::text`.as("expires_on"),
      "lead_days",
      "notes",
      "recurring_expense_id",
      "renewal_task_id",
      sql<string | null>`renewal_for::text`.as("renewal_for"),
      "file_path",
      "file_name",
      "file_size",
      "updated_at",
      "deleted_at",
    ])
    .where("house_id", "=", houseId);
}

/** A function from a row to its owner, with the members' names read in one call. */
export async function ownersOf(
  tx: Transaction,
  rows: readonly DocumentColumns[],
): Promise<(row: DocumentColumns) => DocumentOwner> {
  const memberIds = rows.flatMap((row) => (row.member_id ? [row.member_id] : []));
  const labels = await getMemberLabels(tx, memberIds);
  return (row) => {
    if (row.member_id) {
      const label = labels.get(row.member_id);
      return label ? { kind: "member", id: row.member_id, ...label } : null;
    }
    return row.car_label ? { kind: "car", label: row.car_label } : null;
  };
}

/** Turns rows into list rows, with their tasks read in one call (research R12). */
export async function toSummaries(
  tx: Transaction,
  house: { id: string; timeZone: string },
  rows: readonly DocumentColumns[],
  now: Date,
): Promise<{ summaries: DocumentSummary[]; tasks: Map<string, RenewalTaskState> }> {
  const today = todayIn(house.timeZone, now);
  const tasks = await getRenewalTasks(
    tx,
    house.id,
    rows.flatMap((row) => (row.renewal_task_id ? [row.renewal_task_id] : [])),
  );
  const owner = await ownersOf(tx, rows);
  const summaries = rows.map((row): DocumentSummary => {
    const document = {
      expiresOn: row.expires_on,
      leadDays: row.lead_days,
      renewalFor: row.renewal_for,
    };
    const task = row.renewal_task_id ? (tasks.get(row.renewal_task_id) ?? null) : null;
    const state = renewalState(today, document, task);
    return {
      id: row.id,
      name: row.name,
      type: row.type as DocumentType,
      expiresOn: row.expires_on,
      leadDays: row.lead_days,
      owner: owner(row),
      hasFile: row.file_path !== null,
      group: groupOf(today, document),
      state,
      daysToExpiry: daysToExpiry(today, row.expires_on),
      taskId: task && !task.deleted ? task.id : null,
      assignee: state === "open" ? (task?.assignee ?? null) : null,
    };
  });
  return { summaries, tasks };
}

const GROUP_ORDER: readonly DocumentGroup[] = ["renew_soon", "later", "expired"];

/**
 * The list's order (AC-3.1): "Renew soon", then "Later", each soonest
 * first; "Expired" last, most recently expired first. Ties by name.
 */
export function inListOrder(summaries: readonly DocumentSummary[]): DocumentSummary[] {
  return [...summaries].sort((a, b) => {
    const byGroup = GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group);
    if (byGroup !== 0) return byGroup;
    const byDate = a.expiresOn.localeCompare(b.expiresOn);
    if (byDate !== 0) return a.group === "expired" ? -byDate : byDate;
    return a.name.localeCompare(b.name);
  });
}

/**
 * The house's live documents, in the list's groups and order (AC-3.1,
 * AC-3.2), filtered by member, car and type together (AC-3.3). Two reads:
 * the documents, then their renewal tasks (research R12).
 */
export async function listDocuments(
  tx: Transaction,
  filters: unknown = {},
  now: Date = new Date(),
): Promise<DocumentSummary[]> {
  const { house } = await requireMember(tx);
  const parsed = documentFiltersSchema.safeParse(filters ?? {});
  if (!parsed.success) throw new DocumentError("invalid");
  const { memberId, carLabel, type } = parsed.data;
  let query = selectDocuments(tx, house.id).where("deleted_at", "is", null);
  if (memberId) query = query.where("member_id", "=", memberId);
  if (carLabel) query = query.where("car_label", "=", carLabel);
  if (type) query = query.where("type", "=", type);
  const { summaries } = await toSummaries(tx, house, await query.execute(), now);
  return inListOrder(summaries);
}
