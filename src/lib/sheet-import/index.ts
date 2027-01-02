// Reading an old sheet for an import (spec 015, contracts/import.md): pure
// rules that the import's page runs in the browser. Nothing here can reach
// Google, the server or the database.
export * from "./build-preview";
export * from "./find-tables";
export * from "./old-names";
export { daysIn, readAmount, readDay, type ReadAmount, type ReadDay } from "./read-cells";
export * from "./read-rows";
export * from "./suggest-columns";
export { cut, nameKey } from "./text";
export type * from "./types";
export * from "./unsure";
