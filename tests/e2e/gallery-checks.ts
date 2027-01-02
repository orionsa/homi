import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

// What the gallery's tests share (gallery.spec.ts, look/components.spec.ts).

/** The first set of components (contracts/ui-components.md), by their names in code. */
export const COMPONENTS = [
  "Text",
  "Button",
  "IconButton",
  "Chip",
  "Avatar",
  "Card",
  "Input",
  "Checkbox",
  "BottomSheet",
  "Dialog",
  "Toast",
  "EmptyState",
  // Spec 002, T007 and T008.
  "ColorPicker",
  "PalettePicker",
  // Spec 012, T013.
  "LookPicker",
  "EmojiPicker",
  "PhotoPicker",
  "Steps",
  "ChecklistCard",
  "MemberRow",
  "CoverPhoto",
  // Spec 003, T006 and T007.
  "AmountInput",
  "CategoryPicker",
  "SegmentedControl",
  "MonthSwitcher",
  "Combobox",
  "MoneyRow",
  "SummaryTiles",
  // Spec 003, T009.
  "Select",
  // Spec 006, T002.
  "NavDrawer",
  "SideNav",
  "TopBar",
  "QuickAddButton",
  "SectionTabs",
  "PageBody",
  "CenteredCard",
  // Spec 005, T007.
  "ShoppingItemRow",
  // Spec 007, T003 and T004.
  "TaskRow",
  "PhotoGrid",
  "CalendarWeek",
  "CalendarMonth",
  // Spec 007, T012.
  "EventRow",
  // Spec 007, T013.
  "PeriodSwitcher",
  // Spec 008, T007.
  "NotificationBell",
  "NotificationRow",
  // Spec 009, T009.
  "ProgressBar",
  "ShareBar",
  // Spec 009, T010.
  "PieChart",
  "TrendChart",
  "ComparisonBars",
  // Spec 010, T007.
  "DocumentRow",
  // Spec 010, T012.
  "FileRow",
  // Spec 012, T002.
  "RowList",
  // Spec 012, T004.
  "SummaryCard",
  "SummaryBars",
  "HeroPanel",
  // Spec 016.
  "QrCode",
] as const;

/** Runs the axe accessibility checks on the page; returns what failed, readably. */
export async function axeViolations(page: Page, rules?: string[], include?: string[]) {
  // Wait for overlays to finish fading in: mid-animation colours are blends.
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every(
        (animation) =>
          animation.playState !== "running" ||
          animation.effect?.getTiming().iterations === Infinity,
      ),
  );
  let builder = new AxeBuilder({ page });
  if (rules) builder = builder.withRules(rules);
  // Only these parts of the page: the whole gallery is slow to check in WebKit.
  for (const selector of include ?? []) builder = builder.include(selector);
  const { violations } = await builder.analyze();
  return violations.map(
    (violation) =>
      `${violation.id}: ${violation.help} (${violation.nodes.map((node) => node.target.join(" ")).join(", ")})`,
  );
}
