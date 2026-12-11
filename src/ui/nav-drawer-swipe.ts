/**
 * The drawer's swipe to close (spec 006, AC-1.4; research R3), as plain
 * arithmetic so it can be tested without a browser.
 *
 * The drawer sits on the start edge: the right in Hebrew, the left in
 * English. Dragging it towards that edge moves it with the finger; letting go
 * after more than a third of its width closes it, and less springs it back.
 */
export type ReadingDirection = "ltr" | "rtl";

/**
 * How far a drag moved the drawer towards its edge, in pixels: never below 0
 * (dragging inwards doesn't pull it further out) and never past its width.
 */
export function swipeOffset(deltaX: number, dir: ReadingDirection, width: number): number {
  const towardsEdge = dir === "rtl" ? deltaX : -deltaX;
  return Math.min(Math.max(towardsEdge, 0), width);
}

/** Whether letting go now closes the drawer: more than a third of its width. */
export function swipeCloses(offset: number, width: number): boolean {
  return width > 0 && offset > width / 3;
}

/** The CSS transform that shows the drawer moved by `offset` towards its edge. */
export function swipeTransform(offset: number, dir: ReadingDirection): string {
  if (offset === 0) return "";
  return `translateX(${dir === "rtl" ? offset : -offset}px)`;
}
