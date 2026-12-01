import { listTasks } from "@/modules/tasks"; // allowed: the other module's index.ts
import { listTasks as privateListTasks } from "../../tasks/queries/list-tasks"; // VIOLATION: another module's private file

export function createExpense(): number {
  return listTasks().length + privateListTasks().length;
}
