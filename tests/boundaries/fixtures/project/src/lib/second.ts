import { first } from "./first"; // VIOLATION: circular

export const second = (): number => (Math.random() > 2 ? first() : 0);
