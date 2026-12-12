import { z } from "zod";

import { GROUP_KEYS } from "./groups";
import { normalizeName } from "./names";

/**
 * The shopping module's shared input checks (spec 005, data-model.md). Every
 * value from a request is checked with these before use; the database checks
 * the same limits again (migrations 0014 and 0015).
 *
 * Zod counts lengths in UTF-16 units and the database in characters, so an
 * emoji counts as 2 here and 1 there: the app is slightly stricter, never
 * looser.
 */

export const idSchema = z.uuid();

const nameSchema = (maxLength: number) =>
  z.string().transform(normalizeName).pipe(z.string().min(1).max(maxLength));

/** shopping.lists.name: 1–40 characters, normalised. (Empty is allowed for quick lists; see quickListNameSchema.) */
export const listNameSchema = nameSchema(40);

/** shopping.lists.name of a quick list: 0–40 characters; empty means none ("Quick list" and the date). */
export const quickListNameSchema = z
  .string()
  .transform(normalizeName)
  .pipe(z.string().max(40))
  .transform((name) => (name === "" ? null : name));

/** shopping.regular_items.name and shopping.trip_items.name: 1–60 characters, normalised. */
export const itemNameSchema = nameSchema(60);

/** shopping.trip_items.group_key and shopping.regular_items.group_key: one of the 12 groups. */
export const groupKeySchema = z.enum(GROUP_KEYS);

/**
 * Free text up to a length, stored trimmed; empty means none (null). Used for
 * a quantity ("2", "1 kg") and a note.
 */
const optionalTextSchema = (maxLength: number) =>
  z
    .string()
    .trim()
    .max(maxLength)
    .transform((text) => (text === "" ? null : text));

/** shopping.trip_items.quantity and shopping.regular_items.default_quantity: up to 20 characters. */
export const quantitySchema = optionalTextSchema(20);

/** shopping.trip_items.note: up to 100 characters. */
export const noteSchema = optionalTextSchema(100);

/** addItem (contracts/shopping-module.md): a typed name, or a regular item of the list. */
export const addItemSchema = z.object({
  tripId: idSchema,
  name: itemNameSchema,
  group: groupKeySchema.optional(),
  quantity: quantitySchema.optional(),
  note: noteSchema.optional(),
  regularItemId: idSchema.optional(),
});
export type AddItemInput = z.input<typeof addItemSchema>;

/** updateItem: only the fields given change; "" clears a quantity or note. */
export const updateItemSchema = z.object({
  itemId: idSchema,
  quantity: quantitySchema.optional(),
  note: noteSchema.optional(),
  group: groupKeySchema.optional(),
});
export type UpdateItemInput = z.input<typeof updateItemSchema>;
