import { listTasks } from "@/modules/tasks"; // allowed: index.ts

export const count = listTasks().length;
