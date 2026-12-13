import { describe, expect, test } from "bun:test";
import * as cheerio from "cheerio";
import { PROFESSIONS } from "@/libs/vocabulary.ts";
import { PAGES_MAXIMUM, ROWS_PER_PAGE } from "@/src/core/ladder-bounds.ts";
import {
  LadderMarkupUnreadable,
  LadderPageOverBound,
  parseCharId,
  parseDaysAgo,
  parseLadderInteger,
  parseLadderPage,
  pickProfession,
  REJECTION,
  type LadderRow,
  type LadderTable,
  type Rejection,
} from "@/src/core/parse-ladder-page.ts";
import {
  getIntegerFromLadderText,
  getProfessionId,
  parseCharId as parseCharIdReference,
  parseLastOnlineDays,
  parseTable,
  parseTotalPages,
  type PlayerRow,
} from "@/src/parser.ts";

const fixture = await Bun.file(new URL("../fixtures/ladder-aether-p1.html", import.meta.url).pathname).text();

function expectTable(answer: ReturnType<typeof parseLadderPage>): LadderTable {
  if (answer instanceof Error) {
    throw new Error(`expected a table, got ${answer.name}: ${answer.message}`);
  }
  return answer;
}

function composeRowFromReference(row: PlayerRow): LadderRow {
  const [, name, charId, level, profession, honor, days] = row;
  return { name, charId, level, profession: profession as LadderRow["profession"], honor, days };
}

/** The reference's reading of the same text: `parseTable` and `parseTotalPages` over one load. */
function parseWithReference(text: string) {
  const $ = cheerio.load(text);
  const { rows, errors } = parseTable($, "aether", 1);
  return { rows: rows.map(composeRowFromReference), errors, totalPages: parseTotalPages($) };
}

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

describe("against the reference, on the captured page", () => {
  const table = expectTable(parseLadderPage(fixture));
  const reference = parseWithReference(fixture);

  test("every row reads as the reference reads it, field by field and in order", () => {
    expect(table.rows).toHaveLength(ROWS_PER_PAGE);
    expect(table.rows).toEqual(reference.rows);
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
    expect(table.rows[99]).toEqual(reference.rows[99]!);
  });

  test("the page count is the reference's, and nothing is rejected on either side", () => {
    expect(table.totalPages).toBe(390);
    expect(table.totalPages).toBe(reference.totalPages);
    expect(table.rejected).toEqual([]);
    expect(reference.errors).toEqual([]);
  });
});

describe("a row broken in the captured page is rejected where the reference rejects it", () => {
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
    const reference = parseWithReference(text);

    expect(table.rejected.map(({ index, reason }) => ({ index, reason }))).toEqual([
      { index: BROKEN_INDEX, reason: entry.reason },
    ]);
    expect(reference.errors).toHaveLength(1);
    expect(reference.errors[0]).toStartWith(`row ${BROKEN_INDEX}`);
    expect(table.rows).toHaveLength(ROWS_PER_PAGE - 1);
    expect(table.rows).toEqual(reference.rows);
  });
});

describe("the cell readers answer what the reference's answer", () => {
  test.each([
    "378t", " 9550 ", "-20", "0", "1", "-1", "-35", "600630", "600 630", "600 630",
    "", "-", "brak", "1-2", "--5", "12abc", "3.5", "1e3", "0x10",
  ])("parseLadderInteger(%p)", (text) => {
    expect(parseLadderInteger(text)).toBe(getIntegerFromLadderText(text));
  });

  test.each([
    "/profile/view,6805038#char_729,aether",
    "/profile/view,6805038",
    "/profile/view,1#char_,aether",
    "/profile/view,1#char_0,aether",
    "",
  ])("parseCharId(%p)", (href) => {
    expect(parseCharId(href)).toBe(parseCharIdReference(href));
  });

  // The reference folds two readings into one answer: `undefined` for a sentence it does not
  // know and `null` for an account never used. Here the first is `null` and the second a count
  // of days the page turns into `null`.
  test.each([
    "Mniej niż 24h temu", "1 dzień temu", "1 dni temu", "7 dni temu", "209 dni temu",
    "9999 dni temu", "10000 dni temu", "20655 dni temu", "kiedyś tam", "",
  ])("parseDaysAgo(%p)", (text) => {
    const daysAgo = parseDaysAgo(text);
    const reference = parseLastOnlineDays(text);
    if (daysAgo === null) {
      expect(reference).toBeUndefined();
    } else if (daysAgo >= 10_000) {
      expect(reference).toBeNull();
    } else {
      expect(reference).toBe(daysAgo);
    }
  });

  test.each([
    ["Wojownik", "306w"], ["Mag", "331m"], ["Paladyn", "362p"], ["Tropiciel", "378t"],
    ["Tancerz ostrzy", "335b"], ["Łowca", "316h"], ["owca", "316h"], ["", "378t"],
    // Unicode gives "ł" no decomposition, so only the hand fold reads this one, with no letter to fall back on.
    ["Lowca", "316"], ["TANCERZ OSTRZY", "335"],
    ["Nekromanta", "300"], ["Nekromanta", "300x"], ["", ""],
  ])("pickProfession(%p, %p)", (title, levelText) => {
    expect(pickProfession(title, levelText)).toBe(getProfessionId(title, levelText) as never);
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

describe("the page count's fallbacks agree with the reference's", () => {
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
    expect(parseWithReference(text).totalPages).toBe(expected);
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
