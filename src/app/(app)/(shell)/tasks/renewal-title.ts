import { isolate } from "@/lib/format";
import type { RenewalKind } from "@/modules/tasks";

/** Translates `tasks.renewal.*`: "Renew: {name}" and the like. */
export type RenewalTranslator = (key: RenewalKind, values: { name: string }) => string;

/**
 * A task's title as lists, Today, the calendar and the task page show it
 * (spec 010, AC-4.5; research R3). A document's renewal task gets its
 * kind's words before its name, in the viewer's language: "Renew: Car
 * insurance", "טסט: Mazda 3". The name is typed text, so it keeps its own
 * direction inside them. Any other task's title is shown as typed.
 */
export function renewalTitle(
  t: RenewalTranslator,
  task: { title: string; renewalKind?: RenewalKind | null },
): string {
  return task.renewalKind ? t(task.renewalKind, { name: isolate(task.title) }) : task.title;
}
