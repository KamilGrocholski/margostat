/**
 * The ranking's page size, the longest walk this program takes, and the days past which an account
 * was never used, apart from the parser that reads the ranking: every published file is bounded by
 * them, and the page reads those files without bundling `cheerio`, which `parse-ladder-page.ts`
 * loads.
 */

/** The ranking's page (R7). */
export const ROWS_PER_PAGE = 100;

// The longest walk on record is 830 pages (design §9.3, measured 2026-12-13).
export const PAGES_MAXIMUM = 2000;

// The ranking prints about 20655 days, a date in 1969, for an account never used (CONTEXT.md).
export const NEVER_ONLINE_DAYS = 10_000;
