/**
 * The cookie that shows today's design instead of the new look on previews
 * and local runs, so the two can be compared and both are tested (spec 012,
 * research R3; decision #103). Ignored in production, whoever sends it.
 * Playwright sets it too (playwright.config.ts), so this file imports nothing.
 */
export const DESIGN_COOKIE = "homi-design";
/** Its one value that counts; without it the new look shows. */
export const CURRENT_DESIGN = "current";
