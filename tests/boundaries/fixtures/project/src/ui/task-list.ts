import { listTasks } from "@/modules/tasks"; // VIOLATION: src/ui must not use modules

export const items = listTasks();
