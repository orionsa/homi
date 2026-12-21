/**
 * Example documents for the test houses (spec 010, research R13), so every
 * quickstart scenario can be run on a preview without setting anything up.
 * All names are made up, and no document has a number that looks like a
 * real one. Runs after `seedBudgets` (its yearly car insurance bill) and
 * `seedTasks`, in the same transaction; the two files are stored after it
 * commits (`storeSeedFiles`).
 *
 * Test House A, a document in every state (research R2):
 * - "Passport", Admin A's, expiring in 25 days: renew soon, taken by Adult A.
 * - "Home insurance", the house's, in 15 days: renew soon, in the open pool,
 *   with Adult A's "Remind me tomorrow".
 * - "Car insurance", the "Family car"'s, in 60 days: later, linked to the
 *   seeded yearly car insurance bill, with a PDF.
 * - "Car test", the "Family car"'s, 5 days ago: expired, in the open pool.
 * - "Fridge warranty", the house's, in 10 days: its renewal done by Admin A
 *   with no new date ("Renewed? Enter the new expiry date"), with a photo.
 * - "Driving licence", Adult A's, in 20 days: its renewal cancelled by Admin A.
 * - "Kid A's passport", Kid A's, in 400 days: later.
 *
 * Test House B: "Home insurance" in 200 days, for the isolation tests.
 *
 * Every row has a fixed id, so running the seed again puts each seeded
 * document, renewal task and snooze back as described here. What the
 * testers added by hand stays.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

import type postgres from "postgres";

import { todayIn } from "../src/lib/months.ts";
import { seedBudgetsId } from "./seed-budgets.ts";
import { seedReminders } from "./seed-tasks.ts";

export type SeedDocumentsMembers = { adminId: string; adultId: string; kidId: string };

/** A file the seed stores in the `documents` bucket once its transaction commits. */
export type SeedFile = { path: string; type: "application/pdf" | "image/jpeg"; bytes: Uint8Array };

/** A fixed id per house and name, so running the seed again updates the same rows. */
export function seedDocumentsId(houseId: string, name: string): string {
  const hex = createHash("md5").update(`${houseId}:documents:${name}`).digest("hex");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `4${hex.slice(13, 16)}`,
    `8${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join("-");
}

/** A day `days` after `day` (both "YYYY-MM-DD"). */
function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * A small, valid one-page PDF that says it's an example, made here so the
 * repository holds no document: what a browser's viewer opens.
 */
export function examplePdf(title: string): Uint8Array {
  const text = `BT /F1 18 Tf 72 720 Td (${title}) Tj 0 -28 Td /F1 12 Tf (A made-up example for testing Homi.) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let body = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((object, index) => {
    offsets.push(body.length);
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) body += `${String(offset).padStart(10, "0")} 00000 n \n`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(body);
}

/** A made-up picture (a card on teal), kept beside this script. */
function examplePhoto(): Uint8Array {
  return new Uint8Array(readFileSync(new URL("./seed-files/example-photo.jpg", import.meta.url)));
}

type Row = Record<string, string | number | boolean | Date | null>;

type RenewalKind = "renew" | "car_test" | "warranty";

/** The words before a renewal task's title, by the document's type (as `renewalKindFor`). */
const KIND: Record<string, RenewalKind> = {
  insurance: "renew",
  passport: "renew",
  licence: "renew",
  id_card: "renew",
  other: "renew",
  car_test: "car_test",
  warranty: "warranty",
};

/**
 * Writes the test houses' documents, their renewal tasks and the snooze, and
 * answers the files to store. Dates are days in Israel, the houses' time zone.
 */
export async function seedDocuments(
  tx: postgres.TransactionSql,
  houses: { a: string; b: string },
  members: SeedDocumentsMembers,
  today: string = todayIn("Asia/Jerusalem"),
): Promise<SeedFile[]> {
  const { adminId, adultId, kidId } = members;
  const files: SeedFile[] = [];
  const renewalTasks: string[] = [];

  const put = async (table: string, row: Row) => {
    const columns = Object.keys(row).filter((column) => column !== "id");
    await tx`
      insert into ${tx(table)} ${tx(row as Record<string, never>)}
      on conflict (id) do update set ${tx(row as Record<string, never>, ...columns)}, deleted_at = null, deleted_by = null`;
  };

  type Seeded = {
    key: string;
    name: string;
    type: string;
    expiresIn: number;
    memberId?: string;
    carLabel?: string;
    billId?: string;
    file?: { type: SeedFile["type"]; name: string };
    /** Its renewal task, made for its expiry date; none before its window. */
    task?: {
      status: "open" | "accepted" | "done" | "cancelled";
      assigneeId?: string;
      by?: string;
    };
  };

  const document = async (houseId: string, seeded: Seeded) => {
    const id = seedDocumentsId(houseId, seeded.key);
    const expiresOn = addDays(today, seeded.expiresIn);
    const taskId = seeded.task ? seedDocumentsId(houseId, `${seeded.key}-renewal`) : null;
    let file: { path: string; name: string; size: number } | null = null;
    if (seeded.file) {
      const extension = seeded.file.type === "application/pdf" ? "pdf" : "jpg";
      const bytes =
        seeded.file.type === "application/pdf" ? examplePdf(seeded.name) : examplePhoto();
      const path = `${houseId}/documents/${id}/${seedDocumentsId(houseId, `${seeded.key}-file`)}.${extension}`;
      files.push({ path, type: seeded.file.type, bytes });
      file = { path, name: seeded.file.name, size: bytes.length };
    }
    await put("documents.documents", {
      id,
      house_id: houseId,
      name: seeded.name,
      type: seeded.type,
      member_id: seeded.memberId ?? null,
      car_label: seeded.carLabel ?? null,
      expires_on: expiresOn,
      lead_days: 30,
      notes: null,
      recurring_expense_id: seeded.billId ?? null,
      renewal_task_id: taskId,
      renewal_for: taskId ? expiresOn : null,
      file_path: file?.path ?? null,
      file_name: file?.name ?? null,
      file_size: file?.size ?? null,
      created_by: adminId,
    });
    if (!seeded.task || !taskId) return { id, taskId };
    const { status, assigneeId, by } = seeded.task;
    const [now] = await tx<{ at: Date }[]>`select now() as at`;
    await put("tasks.tasks", {
      id: taskId,
      house_id: houseId,
      type: "todo",
      title: seeded.name,
      description: null,
      location: null,
      due_on: expiresOn,
      starts_at: null,
      ends_at: null,
      status,
      assignee_id: status === "accepted" ? (assigneeId ?? null) : null,
      assigned_by: status === "accepted" ? (assigneeId ?? null) : null,
      declined_by: null,
      decline_reason: null,
      status_before_done: status === "done" ? "open" : null,
      done_at: status === "done" ? now!.at : null,
      done_by: status === "done" ? (by ?? adminId) : null,
      cancelled_at: status === "cancelled" ? now!.at : null,
      cancelled_by: status === "cancelled" ? (by ?? adminId) : null,
      event_id: null,
      series_id: null,
      occurs_on: null,
      occurrence_number: null,
      detached: false,
      renewal_document_id: id,
      renewal_kind: KIND[seeded.type]!,
      created_by: adminId,
    });
    if (seeded.memberId) {
      await tx`
        insert into tasks.task_for_whom (id, house_id, task_id, member_id)
        values (${seedDocumentsId(houseId, `${seeded.key}-for`)}, ${houseId}, ${taskId}, ${seeded.memberId})
        on conflict do nothing`;
    }
    renewalTasks.push(taskId);
    return { id, taskId };
  };

  const a = houses.a;
  await document(a, {
    key: "passport",
    name: "Passport",
    type: "passport",
    expiresIn: 25,
    memberId: adminId,
    task: { status: "accepted", assigneeId: adultId },
  });
  const home = await document(a, {
    key: "home-insurance",
    name: "Home insurance",
    type: "insurance",
    expiresIn: 15,
    task: { status: "open" },
  });
  await document(a, {
    key: "car-insurance",
    name: "Car insurance",
    type: "insurance",
    expiresIn: 60,
    carLabel: "Family car",
    billId: seedBudgetsId(a, "bill-car-insurance"),
    file: { type: "application/pdf", name: "car-insurance-policy.pdf" },
  });
  await document(a, {
    key: "car-test",
    name: "Car test",
    type: "car_test",
    expiresIn: -5,
    carLabel: "Family car",
    task: { status: "open" },
  });
  await document(a, {
    key: "fridge-warranty",
    name: "Fridge warranty",
    type: "warranty",
    expiresIn: 10,
    file: { type: "image/jpeg", name: "fridge-receipt.jpg" },
    task: { status: "done", by: adminId },
  });
  await document(a, {
    key: "driving-licence",
    name: "Driving licence",
    type: "licence",
    expiresIn: 20,
    memberId: adultId,
    task: { status: "cancelled", by: adminId },
  });
  await document(a, {
    key: "kid-passport",
    name: "Kid A's passport",
    type: "passport",
    expiresIn: 400,
    memberId: kidId,
  });
  await document(houses.b, {
    key: "home-insurance",
    name: "Home insurance",
    type: "insurance",
    expiresIn: 200,
  });

  // Adult A's "Remind me tomorrow" on Home insurance: 09:00 tomorrow, Israel time.
  // A snooze a tester added since replaced it: that one goes, so the seeded
  // one can wait again (one waiting snooze per person and task).
  await tx`
    update documents.renewal_snoozes set deleted_at = now()
    where member_id = ${adultId} and task_id = ${home.taskId!}
      and id <> ${seedDocumentsId(a, "home-insurance-snooze")}
      and sent_at is null and deleted_at is null`;
  await put("documents.renewal_snoozes", {
    id: seedDocumentsId(a, "home-insurance-snooze"),
    house_id: a,
    member_id: adultId,
    document_id: home.id,
    task_id: home.taskId!,
    remind_at: (
      await tx<{ at: Date }[]>`
        select (${`${addDays(today, 1)} 09:00`}::timestamp at time zone 'Asia/Jerusalem') as at`
    )[0]!.at,
    sent_at: null,
    created_by: adultId,
  });

  await seedReminders(tx, { tasks: renewalTasks, events: [] });
  return files;
}

/**
 * Stores the seeded files in the `documents` bucket with the service role,
 * replacing what's there (they're the same each run).
 */
export async function storeSeedFiles(
  settings: { supabaseUrl: string; serviceRoleKey: string },
  files: readonly SeedFile[],
): Promise<void> {
  for (const file of files) {
    const response = await fetch(
      `${settings.supabaseUrl}/storage/v1/object/documents/${file.path}`,
      {
        method: "POST",
        headers: {
          apikey: settings.serviceRoleKey,
          Authorization: `Bearer ${settings.serviceRoleKey}`,
          "Content-Type": file.type,
          "x-upsert": "true",
        },
        body: new Blob([file.bytes as Uint8Array<ArrayBuffer>], { type: file.type }),
      },
    );
    if (!response.ok) {
      throw new Error(`Supabase storage refused a seeded document file (HTTP ${response.status}).`);
    }
  }
}
