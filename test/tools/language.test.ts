import { describe, expect, test } from "bun:test";
import { Glob } from "bun";
import { getCommentBlocks, getRegexLiterals, getStringLiterals } from "@/test/tools/source-text.ts";

// The guard for the language boundary in AGENTS.md: English everywhere except the text a
// player reads and the keys that match material captured from Margonem.
//
// It is a smoke guard, not a proof. Polish without diacritics passes it — its job is to catch
// drift, not to certify that every sentence is English.

const POLISH = /[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/;

// The game's own names for its professions. They are proper nouns of somebody else's system,
// so a comment written in English may still have to spell one: `parse-ladder-page.ts` reads them
// out of the ranking's markup and the page prints them.
const GAME_NAMES = ["Wojownik", "Mag", "Paladyn", "Tropiciel", "Tancerz ostrzy", "Łowca"];

/**
 * The files allowed to hold a Polish string literal, and why.
 *
 * ⚠️ Frozen as a list rather than a rule, and the list is the point. No pattern can tell a
 * label a player reads from a Polish sentence that slipped into a comment-free line, so what a
 * machine can hold is *which files are allowed to*. A further one appearing is a decision
 * somebody should have to make on purpose.
 *
 * `phrase` exists because a Polish string can carry no diacritic at all: "≤ 7 dni" is one, and
 * the detector above is blind to it. Without naming the phrase, a file holding only such strings
 * would silently drop out of the second direction of the check.
 */
const SPEAKS_POLISH: Array<{ file: string; phrase?: string }> = [
  // The page's copy: every Polish string a player reads lives in a ui file of web/ (design §10).
  { file: "web/all-worlds-board.ts" },
  { file: "web/board-status.ts" },
  { file: "web/count-text.ts" },
  { file: "web/histogram-tip.ts" },
  { file: "web/history-board.ts" },
  { file: "web/named-ranges.ts" },
  { file: "web/ranking-order.ts" },
  { file: "web/sticky-bar.ts" },
  { file: "web/world-levels-board.ts" },
  { file: "web/world-professions-board.ts" },
  // The professions as the ranking names them, and the sentence a suspect snapshot carries to the page.
  { file: "shared/vocabulary.ts" },
  { file: "scraper/check-population.ts" },
  // Tests pinning the Polish interface, the ranking's spelling and the suspect sentence.
  // This file is on the list because it spells the game's professions: a guard exempting
  // itself would be the first thing to go stale.
  { file: "test/tools/language.test.ts" },
  { file: "test/scraper/check-population.test.ts" },
  { file: "test/web/fold-world-levels.test.ts" },
  { file: "test/shared/parse-filter-file.test.ts" },
  { file: "test/scraper/parse-ladder-page.test.ts" },
  { file: "test/lib/text-order.test.ts" },
  { file: "test/web/page.test.ts" },
  { file: "test/tools/scrape.test.ts" },
  { file: "test/web/all-worlds-board.test.ts" },
  { file: "test/web/count-text.test.ts" },
  { file: "test/web/histogram-tip.test.ts" },
  { file: "test/web/history-board.test.ts" },
  { file: "test/web/sticky-bar.test.ts" },
  { file: "test/web/world-levels-board.test.ts" },
  { file: "test/web/world-professions-board.test.ts" },
];

// Every directory holding a source of ours. A new one that is not here is a whole layer
// the boundary stops being checked over, which is why the first test below counts.
const SCANNED = ["lib/**/*.ts", "shared/**/*.ts", "scraper/**/*.ts", "web/**/*.ts", "tools/**/*.ts", "test/**/*.ts"];

const sources = new Map<string, string>();
for (const pattern of SCANNED) {
  for await (const file of new Glob(pattern).scan(".")) {
    sources.set(file, await Bun.file(file).text());
  }
}
const files = [...sources.keys()].sort();

describe("the language boundary", () => {
  test("the scan reaches every source file it claims to", () => {
    expect(files.length).toBeGreaterThan(15);
    for (const { file } of SPEAKS_POLISH) {
      expect(files).toContain(file);
    }
  });

  test("no comment is written in Polish", () => {
    // Quotations are exempt: a comment explaining why a bar said "Ładowanie…" has to be able
    // to say what it said. So is a profession's name, which is the game's and not ours.
    const getProse = (comment: string) => {
      let text = comment.replace(/"[^"]*"/g, "").replace(/„[^”"]*[”"]/g, "");
      for (const name of GAME_NAMES) text = text.replaceAll(name, "");
      return text;
    };

    const offenders: string[] = [];
    for (const [file, source] of sources) {
      for (const comment of getCommentBlocks(source)) {
        if (POLISH.test(getProse(comment))) offenders.push(`${file}: ${comment.trim().slice(0, 80)}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  test("only the listed files hold a Polish string", () => {
    const allowed = new Set(SPEAKS_POLISH.map((entry) => entry.file));
    const offenders: string[] = [];

    for (const [file, source] of sources) {
      if (allowed.has(file)) continue;
      for (const literal of getStringLiterals(source)) {
        if (POLISH.test(literal)) offenders.push(`${file}: ${literal.slice(0, 60)}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  test("every listed file still holds one", () => {
    // The other direction. An entry that stops being true is a file whose Polish moved
    // somewhere else — and the list would go on guarding nothing while looking like it did.
    for (const { file, phrase } of SPEAKS_POLISH) {
      const source = sources.get(file)!;
      // Patterns count as well as strings: a reader of the ranking can hold its "N dni temu" in
      // a regex and nowhere else.
      const written = [...getStringLiterals(source), ...getRegexLiterals(source)];
      const speaks = phrase
        ? written.some((literal) => literal.includes(phrase))
        : written.some((literal) => POLISH.test(literal));
      expect(`${file} speaks Polish: ${speaks}`).toBe(`${file} speaks Polish: true`);
    }
  });
});
