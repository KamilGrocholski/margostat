/**
 * One page of the ranking, read into rows (design §8). Read with `cheerio`, which the maintainer
 * kept on 2026-12-13 over a text walker (design §9.2). A row that cannot be read is rejected with
 * its reason and never given a substituted value (AGENTS.md R4, D6); whether too many were
 * rejected is the walk's to decide. A page that is not the ranking's table, or one past the
 * bounds below, is a returned failure: this is the edge where those bounds are checked (E1).
 * The "#" column is not read: it is an offset, not a rank (R7), and a snapshot stores rank as
 * the row's index.
 */

import { load, type Cheerio, type CheerioAPI } from "cheerio";
import { assert } from "@/libs/assert.ts";
import { attempt, Caught } from "@/libs/errors.ts";
import { parseInteger } from "@/libs/number-text.ts";
import { PROFESSIONS, type ProfessionId } from "@/libs/vocabulary.ts";
import { MargoStatToolError, TOOL_FAILURE_CODE } from "@/src/core/margostat-tool-error.ts";

export type LadderRow = {
  readonly name: string;
  readonly charId: number;
  readonly level: number;
  readonly profession: ProfessionId;
  readonly honor: number;
  /** 0 is less than 24 hours ago; `null` is an account never used (`CONTEXT.md`, days). */
  readonly days: number | null;
};

export const REJECTION = {
  columns: "columns",
  name: "name",
  charId: "charId",
  level: "level",
  profession: "profession",
  honor: "honor",
  days: "days",
} as const;

export type Rejection = (typeof REJECTION)[keyof typeof REJECTION];

export type RejectedRow = {
  /** The row's place in the page's table, from 0. */
  readonly index: number;
  readonly reason: Rejection;
  /** What the cell held, or the whole row's text where the row has too few cells. */
  readonly found: string;
};

export type LadderTable = {
  readonly rows: readonly LadderRow[];
  readonly rejected: readonly RejectedRow[];
  readonly totalPages: number;
};

export type LadderPageFailure = LadderMarkupUnreadable | LadderPageOverBound;

export class LadderMarkupUnreadable extends MargoStatToolError {
  constructor(message: string, options: ErrorOptions) {
    super(TOOL_FAILURE_CODE.ladderMarkupUnreadable, message, options);
  }
}

export class LadderPageOverBound extends MargoStatToolError {
  readonly maximum: number;

  constructor(message: string, maximum: number) {
    super(TOOL_FAILURE_CODE.ladderPageOverBound, message, {});
    this.maximum = maximum;
  }
}

/** The ranking's page (R7). */
export const ROWS_PER_PAGE = 100;

// The longest walk on record is 830 pages (design §9.3, measured 2026-12-13).
export const PAGES_MAXIMUM = 2000;

// "#", "Gracz", "Poziom", "PH", "Ostatnio online", as the ranking printed them on 2026-08-27
// (test/fixtures/ladder-aether-p1.html).
const CELLS_PER_ROW_MINIMUM = 5;

// The headings the ranking prints over its table (read 2026-08-27). A table holding all three is
// the ranking's, wherever the page puts it.
const LADDER_TABLE_SELECTOR = 'table:has(thead:contains("Gracz"):contains("Poziom"):contains("Ostatnio online"))';

// The ranking prints about 20655 days, a date in 1969, for an account never used (CONTEXT.md).
export const NEVER_ONLINE_DAYS = 10_000;

// The letter the ranking appends to a level ("378t"), read 2026-08-27. The ranking's spelling,
// so it stands in the reader that reads it (N9).
const PROFESSION_BY_LETTER: Readonly<Record<string, ProfessionId>> = {
  w: 1,
  m: 2,
  p: 3,
  t: 4,
  b: 5,
  h: 6,
};

export function parseLadderPage(text: string): LadderTable | LadderPageFailure {
  const $ = attempt(() => load(text));
  if ($ instanceof Caught) {
    return new LadderMarkupUnreadable("the ranking's page could not be read as markup", { cause: $ });
  }

  const table = $(LADDER_TABLE_SELECTOR).first();
  if (table.length === 0) {
    return new LadderMarkupUnreadable("no ladder table on the page: the markup changed", {});
  }

  const rowElements = table.find("tbody tr");
  if (rowElements.length > ROWS_PER_PAGE) {
    return new LadderPageOverBound("more rows on one page than ROWS_PER_PAGE", ROWS_PER_PAGE);
  }

  const rows: LadderRow[] = [];
  const rejected: RejectedRow[] = [];
  for (const [index, rowElement] of rowElements.toArray().entries()) {
    const row = $(rowElement);
    const cells = row.children("td");

    // A row with too few cells
    if (cells.length < CELLS_PER_ROW_MINIMUM) {
      rejected.push({ index, reason: REJECTION.columns, found: row.text().trim() });
      continue;
    }

    const nameCell = pickCell(row.children("td.long-clan").first(), cells.eq(1));
    const levelCell = pickCell(row.children("td.long-level").first(), cells.eq(2));
    const honorCell = pickCell(row.children("td.long-ph").first(), cells.eq(3));
    const daysCell = pickCell(row.children("td.long-last-online").first(), cells.eq(4));

    // The nickname
    const name = nameCell.text().trim();
    if (name === "") {
      rejected.push({ index, reason: REJECTION.name, found: name });
      continue;
    }

    // The charId, from the profile link
    const href = nameCell.find("a").first().attr("href") ?? "";
    const charId = parseCharId(href);
    if (charId === null) {
      rejected.push({ index, reason: REJECTION.charId, found: href });
      continue;
    }

    // The level, never below 1
    const levelText = levelCell.text().trim();
    const level = parseLadderInteger(levelText);
    if (level === null) {
      rejected.push({ index, reason: REJECTION.level, found: levelText });
      continue;
    }
    if (level < 1) {
      rejected.push({ index, reason: REJECTION.level, found: levelText });
      continue;
    }

    // The profession, from the heading's title or the level's letter
    const title = levelCell.find("[title]").first().attr("title") ?? "";
    const profession = pickProfession(title, levelText);
    if (profession === null) {
      rejected.push({ index, reason: REJECTION.profession, found: levelText });
      continue;
    }

    // The honor, which can be negative and can be 0
    const honorText = honorCell.text().trim();
    const honor = parseLadderInteger(honorText);
    if (honor === null) {
      rejected.push({ index, reason: REJECTION.honor, found: honorText });
      continue;
    }

    // The days since last online, and an account never used as `null`
    const daysText = daysCell.text().trim();
    const daysAgo = parseDaysAgo(daysText);
    if (daysAgo === null) {
      rejected.push({ index, reason: REJECTION.days, found: daysText });
      continue;
    }
    const days = daysAgo < NEVER_ONLINE_DAYS ? daysAgo : null;

    rows.push({ name, charId, level, profession, honor, days });
  }
  assert(rows.length + rejected.length === rowElements.length, "every row of the table is read or rejected");

  if (rows.length === 0) {
    return new LadderMarkupUnreadable("not one row of the ladder table could be read: the markup changed", {});
  }

  const totalPages = parseTotalPages($);
  if (totalPages instanceof LadderPageOverBound) {
    return totalPages;
  }
  assert(totalPages >= 1, "a ranking has at least one page");
  assert(totalPages <= PAGES_MAXIMUM, "a page count past PAGES_MAXIMUM was refused above");

  return { rows, rejected, totalPages };
}

/** The cell by its class, and by its position where the ranking printed no class. */
function pickCell<Node>(byClass: Cheerio<Node>, byPosition: Cheerio<Node>): Cheerio<Node> {
  if (byClass.length > 0) {
    return byClass;
  }
  return byPosition;
}

/**
 * `.total-pages`, then the page input's `max`, then the highest page a link names, then 1.
 *
 * The links are read one at a time: joining their numbers into one string once read "2 3 390"
 * as 23390.
 */
function parseTotalPages($: CheerioAPI): number | LadderPageOverBound {
  const stated = [
    parseLadderInteger($(".pagination .total-pages").first().text()),
    parseLadderInteger($("input[name='page'][max]").attr("max") ?? ""),
  ];
  let totalPages = stated.find(isPageCount);
  if (totalPages === undefined) {
    const links = $(".pagination a[href*='page=']").toArray();
    if (links.length > PAGES_MAXIMUM) {
      return new LadderPageOverBound("more pagination links than PAGES_MAXIMUM", PAGES_MAXIMUM);
    }
    totalPages = 1;
    for (const link of links) {
      const page = parseLadderInteger($(link).attr("href")?.match(/page=(\d+)/)?.[1] ?? "");
      if (page !== null) {
        totalPages = Math.max(totalPages, page);
      }
    }
  }
  if (totalPages > PAGES_MAXIMUM) {
    return new LadderPageOverBound("a page count past PAGES_MAXIMUM", PAGES_MAXIMUM);
  }
  return totalPages;
}

function isPageCount(stated: number | null): stated is number {
  if (stated === null) {
    return false;
  }
  return stated >= 1;
}

/**
 * An integer as the ranking spells one: digits, optionally grouped by a space, and optionally
 * followed by the profession letter the level column appends ("378t"). What it strips is named,
 * and everything else is `null`: a blanket `replace(/[^\d-]/g, "")` once read "1-2" as 12.
 */
export function parseLadderInteger(text: string): number | null {
  const ungrouped = text.trim().replace(/[    ]/g, "");
  return parseInteger(ungrouped.replace(/[a-z]$/i, ""));
}

/** `/profile/view,6805038#char_729,aether` is 729. */
export function parseCharId(href: string): number | null {
  const digits = href.match(/#char_(\d+)/)?.[1];
  if (digits === undefined) {
    return null;
  }
  return parseInteger(digits);
}

/**
 * "Mniej niż 24h temu" is 0 and "N dni temu" is N, as the ranking printed them on 2026-08-27.
 * `null` is a sentence it did not print then. An account never used reads as about 20655 here.
 */
export function parseDaysAgo(text: string): number | null {
  const comparable = composeComparableText(text);
  if (comparable.includes("mniej")) {
    if (comparable.includes("24h")) {
      return 0;
    }
  }
  const digits = comparable.match(/(\d+)\s+(?:dni?|dzien)\s+temu/)?.[1];
  if (digits === undefined) {
    return null;
  }
  return parseInteger(digits);
}

/** By the name in the cell's title, then by the letter after the level, or `null`. */
export function pickProfession(title: string, levelText: string): ProfessionId | null {
  const comparableTitle = composeComparableText(title);
  for (const profession of PROFESSIONS) {
    if (composeComparableText(profession.name) === comparableTitle) {
      return profession.id;
    }
  }
  const letter = levelText.trim().toLowerCase().match(/(\d+)\s*([a-z])\s*$/)?.[2];
  if (letter === undefined) {
    return null;
  }
  return PROFESSION_BY_LETTER[letter] ?? null;
}

/**
 * Case, the edges and diacritics folded away. "ł" is folded by hand because Unicode gives it no
 * decomposition, so NFD leaves it whole.
 */
function composeComparableText(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/ł/g, "l")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "");
}
