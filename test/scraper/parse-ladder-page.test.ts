import { describe, expect, test } from "bun:test";
import * as cheerio from "cheerio";
import { PROFESSIONS } from "@/shared/vocabulary.ts";
import { PAGES_MAXIMUM, ROWS_PER_PAGE } from "@/shared/ladder-bounds.ts";
import {
  LadderMarkupUnreadable,
  LadderPageOverBound,
  parseCharId,
  parseDaysAgo,
  parseLadderInteger,
  parseLadderPage,
  pickProfession,
  REJECTION,
  type LadderTable,
  type Rejection,
} from "@/scraper/parse-ladder-page.ts";
import type { LadderRow } from "@/shared/encode-snapshot-files.ts";
import transcript from "@/test/transcripts/ladder-page.json";

const fixture = await Bun.file(new URL("../fixtures/ladder-aether-p1.html", import.meta.url).pathname).text();

function expectTable(answer: ReturnType<typeof parseLadderPage>): LadderTable {
  if (answer instanceof Error) {
    throw new Error(`expected a table, got ${answer.name}: ${answer.message}`);
  }
  return answer;
}

// main:src/parser.ts's reading of the captured page and of the cells below, transcribed on 2026-12-14
// before the reference tree was deleted (W8). It rejected no row of the page.
const REFERENCE_ROWS = transcript.rows as LadderRow[];

const HEADER = `<thead><tr><th>#</th><th>Gracz</th><th>Poziom</th><th>PH</th><th>Ostatnio online</th></tr></thead>`;

type RowText = { charId: string; name: string; level: string; title: string; honor: string; days: string };

const ROW_TEXT: RowText = {
  charId: "11",
  name: "Ktoś",
  level: "300m",
  title: "Mag",
  honor: "42",
  days: "3 dni temu",
};

function composeRowMarkup(row: Partial<RowText>): string {
  const cells = { ...ROW_TEXT, ...row };
  return `<tr>
    <td class="dark-cell id">1</td>
    <td class="long-clan"><a href="/profile/view,1#char_${cells.charId},aether">${cells.name}</a></td>
    <td class="long-level"><span title="${cells.title}">${cells.level}</span></td>
    <td class="long-ph">${cells.honor}</td>
    <td class="long-last-online">${cells.days}</td>
  </tr>`;
}

function composePageMarkup(rows: readonly string[], pagination = ""): string {
  return `<html><body><table>${HEADER}<tbody>${rows.join("")}</tbody></table>${pagination}</body></html>`;
}

function parseOneRow(row: Partial<RowText>): LadderTable | ReturnType<typeof parseLadderPage> {
  return parseLadderPage(composePageMarkup([composeRowMarkup(row), composeRowMarkup({ charId: "12" })]));
}

function expectFirstRow(row: Partial<RowText>): LadderRow {
  const table = expectTable(parseOneRow(row));
  expect(table.rejected).toEqual([]);
  return table.rows[0]!;
}

describe("as the reference read the captured page", () => {
  const table = expectTable(parseLadderPage(fixture));

  test("every row reads as the reference reads it, field by field and in order", () => {
    expect(table.rows).toHaveLength(ROWS_PER_PAGE);
    expect(table.rows).toEqual(REFERENCE_ROWS);
  });

  // The contents of the boundary rows, not only the count (W5).
  test("the first and the last row are what the ranking printed", () => {
    expect(table.rows[0]).toEqual({
      name: "essobe",
      charId: 729,
      level: 378,
      profession: 4,
      honor: 9550,
      days: 0,
    });
    expect(table.rows[99]).toEqual(REFERENCE_ROWS[99]!);
  });

  test("the page count is the reference's, and nothing is rejected on either side", () => {
    expect(table.totalPages).toBe(390);
    expect(table.totalPages).toBe(transcript.totalPages);
    expect(table.rejected).toEqual([]);
  });
});

describe("a row broken in the captured page is rejected where the reference rejected it", () => {
  const BROKEN_INDEX = 41;

  const breaks: readonly { reason: Rejection; mutate: (row: cheerio.Cheerio<any>) => void }[] = [
    { reason: REJECTION.columns, mutate: (row) => void row.children("td").slice(3).remove() },
    { reason: REJECTION.name, mutate: (row) => void row.find("td.long-clan a").text("") },
    { reason: REJECTION.charId, mutate: (row) => void row.find("td.long-clan a").attr("href", "/profile/view,1") },
    { reason: REJECTION.level, mutate: (row) => void row.find("td.long-level span").text("0t") },
    { reason: REJECTION.level, mutate: (row) => void row.find("td.long-level span").text("abc") },
    {
      reason: REJECTION.profession,
      mutate: (row) => void row.find("td.long-level span").attr("title", "Nekromanta").text("300x"),
    },
    { reason: REJECTION.honor, mutate: (row) => void row.find("td.long-ph").text("brak") },
    { reason: REJECTION.honor, mutate: (row) => void row.find("td.long-ph").text("1-2") },
    { reason: REJECTION.days, mutate: (row) => void row.find("td.long-last-online").text("kiedyś tam") },
  ];

  test.each(breaks.map((entry, order) => [`${entry.reason} #${order}`, entry] as const))("%s", (_, entry) => {
    const $ = cheerio.load(fixture);
    entry.mutate($("tbody tr").eq(BROKEN_INDEX));
    const text = $.html();

    const table = expectTable(parseLadderPage(text));

    // The reference rejected the same row and kept every other one.
    expect(table.rejected.map(({ index, reason }) => ({ index, reason }))).toEqual([
      { index: BROKEN_INDEX, reason: entry.reason },
    ]);
    expect(table.rows).toHaveLength(ROWS_PER_PAGE - 1);
    expect(table.rows).toEqual(REFERENCE_ROWS.filter((_, index) => index !== BROKEN_INDEX));
  });
});

describe("the cell readers answer what the reference's answered", () => {
  test.each(transcript.integers.map(([text, value]) => [text as string, value as number | null] as const))("parseLadderInteger(%p) is %p", (text, value) => {
    expect(parseLadderInteger(text)).toBe(value);
  });

  test.each(transcript.charIds.map(([href, value]) => [href as string, value as number | null] as const))("parseCharId(%p) is %p", (href, value) => {
    expect(parseCharId(href)).toBe(value);
  });

  // The transcript says "unread" for a sentence the reference did not know, and null for an account never used.
  test.each(transcript.days.map(([text, days]) => [text as string, days as number | null | "unread"] as const))("parseDaysAgo(%p): %p", (text, days) => {
    const daysAgo = parseDaysAgo(text);
    if (days === "unread") {
      expect(daysAgo).toBeNull();
    } else if (days === null) {
      expect(daysAgo).toBeGreaterThanOrEqual(10_000);
    } else {
      expect(daysAgo).toBe(days);
    }
  });

  // Unicode gives "ł" no decomposition, so only the hand fold reads "Lowca", with no letter to fall back on.
  test.each(transcript.professions.map(([title, levelText, id]) => [title as string, levelText as string, id as number | null] as const))("pickProfession(%p, %p) is %p", (title, levelText, id) => {
    expect(pickProfession(title, levelText)).toBe(id as never);
  });
});

describe("the boundaries of a row (W4)", () => {
  test.each([
    ["-35", -35],
    ["-1", -1],
    ["0", 0],
    ["1", 1],
  ])("an honor of %p reads as %p", (honor, expected) => {
    expect(expectFirstRow({ honor }).honor).toBe(expected);
  });

  test("a level of 1 is read, and 0 and −1 are rejected", () => {
    expect(expectFirstRow({ level: "1m" }).level).toBe(1);
    for (const level of ["0m", "-1"]) {
      const table = expectTable(parseOneRow({ level }));
      expect(table.rejected).toEqual([{ index: 0, reason: REJECTION.level, found: level }]);
    }
  });

  test.each([
    ["Mniej niż 24h temu", 0],
    ["1 dzień temu", 1],
    ["9999 dni temu", 9999],
    ["10000 dni temu", null],
    ["20655 dni temu", null],
  ] as const)("%p is %p days", (days, expected) => {
    expect(expectFirstRow({ days }).days).toBe(expected);
  });

  test("a rejected row keeps what its cell held", () => {
    const table = expectTable(parseOneRow({ days: "kiedyś tam" }));
    expect(table.rejected).toEqual([{ index: 0, reason: REJECTION.days, found: "kiedyś tam" }]);
    expect(table.rows.map((row) => row.charId)).toEqual([12]);
  });
});

describe("the page's bounds are returned failures", () => {
  const composeRows = (count: number) =>
    Array.from({ length: count }, (_, index) => composeRowMarkup({ charId: `${index + 1}` }));

  test("ROWS_PER_PAGE rows are read, and one more is refused with the bound", () => {
    expect(expectTable(parseLadderPage(composePageMarkup(composeRows(ROWS_PER_PAGE)))).rows).toHaveLength(
      ROWS_PER_PAGE,
    );

    const answer = parseLadderPage(composePageMarkup(composeRows(ROWS_PER_PAGE + 1)));
    expect(answer).toBeInstanceOf(LadderPageOverBound);
    expect((answer as LadderPageOverBound).maximum).toBe(ROWS_PER_PAGE);
    expect((answer as LadderPageOverBound).name).toBe("MargoStatTool/LadderPageOverBound");
  });

  test("a page count of PAGES_MAXIMUM is read, and one more is refused with the bound", () => {
    const composeTotal = (count: number) =>
      `<div class="pagination"><div class="total-pages">${count}</div></div>`;

    expect(expectTable(parseLadderPage(composePageMarkup(composeRows(1), composeTotal(PAGES_MAXIMUM)))).totalPages).toBe(
      PAGES_MAXIMUM,
    );

    const answer = parseLadderPage(composePageMarkup(composeRows(1), composeTotal(PAGES_MAXIMUM + 1)));
    expect(answer).toBeInstanceOf(LadderPageOverBound);
    expect((answer as LadderPageOverBound).maximum).toBe(PAGES_MAXIMUM);
  });

  test("more pagination links than PAGES_MAXIMUM are refused", () => {
    const links = Array.from({ length: PAGES_MAXIMUM + 1 }, () => `<a href="?page=2">2</a>`).join("");
    const answer = parseLadderPage(composePageMarkup(composeRows(1), `<div class="pagination">${links}</div>`));
    expect(answer).toBeInstanceOf(LadderPageOverBound);
  });
});

describe("the page count's fallbacks, as the reference's were", () => {
  test.each([
    ["the page input's max", `<input name="page" max="123" type="number">`, 123],
    [
      "the highest link, never their digits joined",
      `<div class="pagination"><a href="?page=2">2</a><a href="?page=3">3</a><a href="?page=390">390</a></div>`,
      390,
    ],
    ["a .total-pages of 0, then the input", `<div class="pagination"><div class="total-pages">0</div></div><input name="page" max="7">`, 7],
    ["no pagination at all", "", 1],
  ])("%s", (_, pagination, expected) => {
    const text = composePageMarkup([composeRowMarkup({})], pagination);
    expect(expectTable(parseLadderPage(text)).totalPages).toBe(expected);
  });
});

describe("a page that is not the ranking's table", () => {
  test.each([
    ["no ladder table", "<table><thead><tr><th>Coś</th></tr></thead></table>"],
    ["an empty table", composePageMarkup([])],
    [
      "a table no row of which can be read",
      composePageMarkup([`<tr><td class="dark-cell id">1</td><td class="long-clan"></td><td class="long-level"></td><td class="long-ph"></td><td class="long-last-online"></td></tr>`]),
    ],
    ["nothing at all", ""],
  ])("%s is LadderMarkupUnreadable", (_, text) => {
    const answer = parseLadderPage(text);
    expect(answer).toBeInstanceOf(LadderMarkupUnreadable);
    expect((answer as LadderMarkupUnreadable).code).toBe("LadderMarkupUnreadable");
  });
});

describe("the professions", () => {
  // Against the captured page, not the derivation: the reader folds case and diacritics away, so
  // asking it about a name taken from PROFESSIONS would ask the table about itself.
  test("the names a player reads are spelled as the ranking printed them", () => {
    const $ = cheerio.load(fixture);
    const titles = new Set([...$("[title]")].map((node) => $(node).attr("title") ?? ""));
    const found = new Map<number, string>();
    for (const title of titles) {
      const id = pickProfession(title, "378");
      if (id !== null) found.set(id, title);
    }

    expect([...found.entries()].sort(([left], [right]) => left - right)).toEqual(
      PROFESSIONS.map(({ id, name }) => [id, name]),
    );
  });

  test("the six letters name the six professions and nothing else", () => {
    const ids = ["w", "m", "p", "t", "b", "h"].map((letter) => pickProfession("nie profesja", `378${letter}`));
    expect(ids).toEqual(PROFESSIONS.map(({ id }) => id));
    expect(pickProfession("nie profesja", "378x")).toBeNull();
  });
});
