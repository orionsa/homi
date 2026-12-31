import { z } from "zod";

import { MAX_AGOROT, parseShekels } from "@/lib/money";
import { storeNameSchema } from "@/modules/finance";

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

/** The most items that can be added at once (spec 014, AC-3.4). */
export const MAX_LINES = 100;

/**
 * addItems (spec 014): a list's lines as typed. The command counts them and
 * checks each name, so its refusals can say which line is the problem.
 */
export const addItemsSchema = z.object({
  tripId: idSchema,
  lines: z.string().array(),
});
export type AddItemsInput = z.input<typeof addItemsSchema>;

/** updateItem: only the fields given change; "" clears a quantity or note. */
export const updateItemSchema = z.object({
  itemId: idSchema,
  quantity: quantitySchema.optional(),
  note: noteSchema.optional(),
  group: groupKeySchema.optional(),
});
export type UpdateItemInput = z.input<typeof updateItemSchema>;

/**
 * A receipt amount at finish (data-model.md trips.must_amount and
 * not_must_amount): agorot from code, or what a person typed, read by
 * `parseShekels`. 0 is allowed here (a trip with nothing in that part),
 * up to ₪9,999,999.99.
 */
export const receiptAmountSchema = z.union([
  z.number().int().min(0).max(MAX_AGOROT),
  z.string().transform((typed, context) => {
    const parsed = parseShekels(typed);
    if (parsed.ok) return parsed.agorot;
    if (parsed.error === "zero") return 0;
    context.addIssue({ code: "custom", message: parsed.error });
    return z.NEVER;
  }),
]);

/**
 * finishTrip (contracts/shopping-module.md; research R4): the store (one the
 * house has, or a new name), both amounts, and the unchecked items to carry
 * over. `categoryId` is for a list without a category of its own (a quick
 * list, T016); a recurring list's own category is always used.
 */
export const finishTripSchema = z
  .object({
    tripId: idSchema,
    storeId: idSchema.optional(),
    // Money's rule for a store's name (finance checks it again when adding it).
    newStoreName: storeNameSchema.optional(),
    mustAmount: receiptAmountSchema,
    notMustAmount: receiptAmountSchema,
    categoryId: idSchema.optional(),
    carryOverItemIds: idSchema
      .array()
      .max(500)
      .default([])
      .transform((ids) => [...new Set(ids)]),
    /**
     * A quick list only (AC-4.3): the recurring list whose current list gets
     * the chosen unchecked items (`carryOverItemIds`), names already there
     * skipped. Left out, they aren't kept.
     */
    moveToListId: idSchema.optional(),
    /**
     * Each expense's description in money (AC-2.5): the form starts them on
     * "Shopping" and "Shopping extras"; empty means none.
     */
    mustDescription: z.string().trim().max(200).default(""),
    notMustDescription: z.string().trim().max(200).default(""),
  })
  .refine((finish) => (finish.storeId === undefined) !== (finish.newStoreName === undefined), {
    message: "Either storeId or newStoreName",
  })
  // A trip with no cost isn't finished (AC-2.6).
  .refine((finish) => finish.mustAmount + finish.notMustAmount > 0, {
    message: "At least one amount above 0",
  });
export type FinishTripInput = z.input<typeof finishTripSchema>;

/** createQuickList (AC-4.1): an optional name; empty shows "Quick list" and the date. */
export const createQuickListSchema = z.object({ name: quickListNameSchema.default("") });
export type CreateQuickListInput = z.input<typeof createQuickListSchema>;

/** createList (AC-3.4): a recurring list's name and money category. */
export const createListSchema = z.object({
  name: listNameSchema,
  categoryId: idSchema,
});
export type CreateListInput = z.input<typeof createListSchema>;

/**
 * updateList (AC-3.5): only the fields given change. The name may be empty
 * (null) only for Supermarket, which then shows its translated name; the
 * command refuses it for any other list.
 */
export const updateListSchema = z.object({
  listId: idSchema,
  name: quickListNameSchema.optional(),
  categoryId: idSchema.optional(),
});
export type UpdateListInput = z.input<typeof updateListSchema>;

/** An order of ids (lists or regular items): each once, at most 200. */
export const orderSchema = idSchema
  .array()
  .max(200)
  .refine((ids) => new Set(ids).size === ids.length, { message: "Each id once" });

/**
 * saveRegularItem (AC-3.1): a new regular item of a recurring list, or a
 * change to one (`regularItemId`). "" clears the default quantity.
 */
export const saveRegularItemSchema = z.object({
  listId: idSchema,
  regularItemId: idSchema.optional(),
  name: itemNameSchema,
  group: groupKeySchema,
  defaultQuantity: quantitySchema.optional(),
  /** Left out: false for a new item, unchanged for an existing one. */
  isNotMust: z.boolean().optional(),
});
export type SaveRegularItemInput = z.input<typeof saveRegularItemSchema>;

/**
 * saveShoppingSetup (AC-7.2): the items ticked or added in the "Shopping"
 * setup step, in the admin's language. At most 200, far more than the
 * suggested list.
 */
export const saveShoppingSetupSchema = z.object({
  items: z
    .array(
      z.object({
        name: itemNameSchema,
        group: groupKeySchema,
        quantity: quantitySchema.optional(),
        isNotMust: z.boolean().default(false),
      }),
    )
    .max(200),
});
export type SaveShoppingSetupInput = z.input<typeof saveShoppingSetupSchema>;
