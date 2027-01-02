/**
 * What the row components share. Under the pointer a row is filled with
 * `hover`, never `muted`: that fills its chips and its icon's tile, which
 * would disappear. In the new look (spec 012) also: a soft fill behind the
 * icon or emoji at the row's start, rounder corners, and the same `hover`
 * fill while the row is pressed.
 */
export const rowLook = "hover:bg-hover look:rounded-lg look:active:bg-hover";
export const rowIconLook =
  "look:mt-0 look:flex look:size-10 look:items-center look:justify-center look:rounded-md look:bg-muted look:text-foreground";
