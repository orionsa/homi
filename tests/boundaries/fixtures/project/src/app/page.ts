import { createExpense } from "@/modules/finance"; // allowed: index.ts
import { listTasks } from "@/modules/tasks/queries/list-tasks"; // VIOLATION: a module's private file

export const total = createExpense() + listTasks().length;
