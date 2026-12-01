import { second } from "./second"; // VIOLATION: first.ts and second.ts import each other

export const first = (): number => second() + 1;
